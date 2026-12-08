#!/usr/bin/env python3
"""驗證報告上傳到 Google 文件：截圖走 rclone，文件走 Drive API，全程不經對話 context。

只需要 python3 與設定好的 rclone remote，不依賴任何平台的 Drive connector，
所以 Claude Code、Codex 等能跑 shell 的平台都用同一支。

  python3 upload-report.py --slug <task-slug> --evidence "$TASK/evidence" \
      --html "$TASK/notes/report.html" --title "Task <n> 驗證報告"

HTML 裡的截圖寫成 <img src="evidence/<檔名>">，上傳後自動換成 Drive 的嵌入網址。
只想看換完的 HTML（不上傳）：

  python3 upload-report.py rewrite --html report.html --ids lsjson.json

資安類任務（描述尚未修好的漏洞）加 --private，或設環境變數 DAODAO_VERIFY_REPORT_PRIVATE=1：
報告放進不分享的 daodao-verify-reports-private/，轉檔後撤掉所有「知道連結的人」權限並回讀確認，
撤不掉就以非零結束。
"""

import argparse
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT_DIR = 'dev-task-verify-reports'
# 公開根資料夾本身是「知道連結的人可看」，放在底下的檔案都會繼承、刪不掉（cannotDeletePermission）；
# 私人報告一律放在這個由 rclone 身分建立、不分享的根資料夾
PRIVATE_ROOT_DIR = 'daodao-verify-reports-private'
PRIVATE_ENV = 'DAODAO_VERIFY_REPORT_PRIVATE'
# 測試用：指向假的 Drive API；正式使用不要設
DRIVE_API = os.environ.get('DAODAO_DRIVE_API', 'https://www.googleapis.com').rstrip('/')
MAX_ATTEMPTS = 6
IMG_SRC = re.compile(r'''src=(["'])evidence/([^"']+)\1''')


def embed_url(file_id):
    return f'https://drive.google.com/uc?export=view&id={file_id}'


def rewrite_html(html, ids):
    """把 src="evidence/<檔名>" 換成 Drive 網址。檔名不在 ids 裡就整批失敗，不產出缺圖的報告。"""
    missing = sorted({m.group(2) for m in IMG_SRC.finditer(html)} - ids.keys())
    if missing:
        raise SystemExit(f'HTML 引用了 evidence/ 裡沒有上傳的檔案：{", ".join(missing)}')
    return IMG_SRC.sub(lambda m: f'src={m.group(1)}{embed_url(ids[m.group(2)])}{m.group(1)}', html)


def referenced_files(html, evidence_dir):
    """報告 HTML 引用的 evidence 檔名，只有這些會上傳。

    task 的 evidence/ 常混著未遮罩截圖、server log、API 回應（含使用者信箱），
    整個資料夾同步到「知道連結就能看」的 Drive 資料夾會一起外流（daodao#451）。
    檔名帶路徑或本機不存在就整批失敗。
    """
    names = sorted({m.group(2) for m in IMG_SRC.finditer(html)})
    bad = [n for n in names if '/' in n or '\\' in n or n.startswith('.')]
    if bad:
        raise SystemExit(f'截圖檔名不可含路徑：{", ".join(bad)}')
    missing = [n for n in names if not os.path.isfile(os.path.join(evidence_dir, n))]
    if missing:
        raise SystemExit(f'HTML 引用了 evidence/ 裡沒有的檔案：{", ".join(missing)}')
    return names


def ids_from_lsjson(entries):
    return {e['Name']: e['ID'] for e in entries if not e.get('IsDir')}


def rclone(*args):
    return subprocess.run(['rclone', *args], check=True, capture_output=True, text=True).stdout


def access_token(remote):
    rclone('lsd', f'{remote}:')  # 讓 rclone 先刷新過期的 token
    conf = json.loads(rclone('config', 'dump'))
    if remote not in conf:
        raise SystemExit(f'找不到 rclone remote「{remote}」，一次性設定見 verify-report.md')
    return json.loads(conf[remote]['token'])['access_token']


class DriveError(SystemExit):
    """沒被接住時跟原本一樣印訊息、以非零結束；私人模式撤權限時接住它，繼續處理其他檔案。"""

    def __init__(self, code, detail):
        super().__init__(f'Drive API {code}：{detail}')
        self.status = code
        self.detail = detail


def backoff_seconds(attempt):
    base = float(os.environ.get('DAODAO_DRIVE_BACKOFF_BASE', '2'))
    return base * (2 ** attempt) + random.uniform(0, base)


def rate_limited(code, detail):
    # rclone 共用 client 常撞 rateLimitExceeded（403）；429 是 Drive 的另一種限流回應
    return code == 429 or (code == 403 and ('rateLimitExceeded' in detail or 'userRateLimitExceeded' in detail))


def drive_request(token, url, body=None, content_type=None, method='POST'):
    headers = {'Authorization': f'Bearer {token}'}
    if content_type:
        headers['Content-Type'] = content_type
    for attempt in range(MAX_ATTEMPTS):
        req = urllib.request.Request(url, data=body, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req) as res:
                return json.loads(res.read() or b'{}')
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors='replace')
            if rate_limited(e.code, detail) and attempt < MAX_ATTEMPTS - 1:
                time.sleep(backoff_seconds(attempt))
                continue
            raise DriveError(e.code, detail)


# supportsAllDrives：remote 設了 team_drive（團隊共用雲端硬碟）時 Drive API 才找得到父資料夾；個人雲端硬碟不受影響
def permissions_url(file_id, permission_id=None):
    suffix = f'/{permission_id}' if permission_id else ''
    return f'{DRIVE_API}/drive/v3/files/{file_id}/permissions{suffix}?supportsAllDrives=true'


def make_public(token, file_id):
    return drive_request(
        token,
        permissions_url(file_id) + '&sendNotificationEmail=false',
        json.dumps({'role': 'reader', 'type': 'anyone'}).encode(),
        'application/json',
    )


def public_permissions(token, file_id):
    res = drive_request(token, permissions_url(file_id) + '&fields=permissions(id,type,role)', method='GET')
    return [p for p in res.get('permissions', []) if p.get('type') == 'anyone']


def revoke_public(token, file_ids, check_ids=()):
    """撤掉 file_ids 上所有「知道連結的人」權限，再回讀 file_ids + check_ids 確認一個都不剩。

    先撤資料夾再撤文件：文件從資料夾繼承的權限只能在資料夾上刪。
    回傳仍公開或無法確認的檔案 ID；空清單才算撤乾淨。
    """
    for file_id in file_ids:
        try:
            for p in public_permissions(token, file_id):
                try:
                    drive_request(token, permissions_url(file_id, p['id']), method='DELETE')
                except DriveError as e:
                    print(f'撤不掉 {file_id} 的公開權限：{e.status} {e.detail}', file=sys.stderr)
        except DriveError as e:
            print(f'讀不到 {file_id} 的權限：{e.status} {e.detail}', file=sys.stderr)
    # 繼承權限的移除可能慢一點才生效，回讀不過就等一下再讀
    pending = list(dict.fromkeys([*file_ids, *check_ids]))
    for attempt in range(3):
        still = []
        for file_id in pending:
            try:
                if public_permissions(token, file_id):
                    still.append(file_id)
            except DriveError:
                still.append(file_id)
        if not still:
            return []
        pending = still
        if attempt < 2:
            time.sleep(backoff_seconds(attempt))
    return pending


def upload_doc(token, title, folder_id, html):
    boundary = uuid.uuid4().hex
    meta = {'name': title, 'mimeType': 'application/vnd.google-apps.document', 'parents': [folder_id]}
    body = (
        f'--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(meta)}\r\n'
        f'--{boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n{html}\r\n--{boundary}--\r\n'
    ).encode()
    return drive_request(
        token,
        f'{DRIVE_API}/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true',
        body,
        f'multipart/related; boundary={boundary}',
    )


def folder_id(remote, parent, name):
    for e in json.loads(rclone('lsjson', '--dirs-only', f'{remote}:{parent}')):
        if e['Name'] == name:
            return e['ID']
    raise SystemExit(f'Drive 上找不到資料夾 {parent}/{name}')


def upload(args):
    root = PRIVATE_ROOT_DIR if args.private else ROOT_DIR
    task_dir = f'{root}/{args.slug}'
    evidence_dir = f'{args.remote}:{task_dir}/evidence'
    with open(args.html, encoding='utf-8') as f:
        source_html = f.read()
    names = referenced_files(source_html, args.evidence)
    rclone('mkdir', evidence_dir)
    token = access_token(args.remote)
    if args.private:
        # 私人根資料夾若被人手動分享出去，底下的報告全都會繼承公開權限：先擋下，不上傳任何東西
        root_id = folder_id(args.remote, '', PRIVATE_ROOT_DIR)
        if public_permissions(token, root_id):
            raise SystemExit(f'{PRIVATE_ROOT_DIR}/ 被設成「知道連結的人可看」，先到 Drive 取消分享再上傳')
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.txt') as files_from:
        files_from.write(''.join(f'{n}\n' for n in names))
        files_from.flush()
        # 只傳報告用到的檔，不同步整個 evidence 資料夾
        rclone('copy', '--files-from', files_from.name, args.evidence, evidence_dir)
    uploaded = ids_from_lsjson(json.loads(rclone('lsjson', evidence_dir)))
    ids = {n: uploaded[n] for n in names if n in uploaded}
    html = rewrite_html(source_html, ids)

    task_folder = folder_id(args.remote, root, args.slug)
    if args.private:
        doc = upload_private(token, args.title, task_folder, html, list(ids.values()))
    else:
        # Google 文件轉檔時要能公開抓到圖片才嵌得進去；設在 task 資料夾會套用到裡面所有檔案
        make_public(token, task_folder)
        doc = upload_doc(token, args.title, task_folder, html)
        make_public(token, doc['id'])
    print(json.dumps(
        {'docUrl': doc['webViewLink'], 'docId': doc['id'], 'images': len(ids), 'private': args.private},
        ensure_ascii=False,
    ))
    if args.private:
        print('私人報告：公開 repo 的 issue 留言不要貼這個連結，寫「驗證報告為私人文件，需要請向維護者索取」', file=sys.stderr)


def upload_private(token, title, task_folder, html, image_ids):
    """轉檔期間暫時開放 task 資料夾讓 Google 文件抓得到截圖，轉完立刻撤掉並回讀確認。"""
    doc = None
    try:
        make_public(token, task_folder)
        doc = upload_doc(token, title, task_folder, html)
    finally:
        targets = [task_folder] + ([doc['id']] if doc else [])
        leaked = revoke_public(token, targets, image_ids)
        if leaked:
            raise SystemExit(
                f'私人報告仍有「知道連結的人可看」權限沒撤掉：{", ".join(leaked)}。'
                '不要貼出連結，到 Drive 手動取消分享後再重跑'
            )
    return doc


def main(argv):
    if argv[:1] == ['files']:
        p = argparse.ArgumentParser(prog='upload-report.py files')
        p.add_argument('--html', required=True)
        p.add_argument('--evidence', required=True)
        a = p.parse_args(argv[1:])
        with open(a.html, encoding='utf-8') as f:
            sys.stdout.write(''.join(f'{n}\n' for n in referenced_files(f.read(), a.evidence)))
        return

    if argv[:1] == ['rewrite']:
        p = argparse.ArgumentParser(prog='upload-report.py rewrite')
        p.add_argument('--html', required=True)
        p.add_argument('--ids', required=True, help='rclone lsjson 的輸出檔')
        a = p.parse_args(argv[1:])
        with open(a.html, encoding='utf-8') as f, open(a.ids, encoding='utf-8') as g:
            sys.stdout.write(rewrite_html(f.read(), ids_from_lsjson(json.load(g))))
        return

    p = argparse.ArgumentParser(prog='upload-report.py')
    p.add_argument('--slug', required=True, help='task 資料夾名，例如 392-chat-archived-unread')
    p.add_argument('--evidence', required=True, help='本機截圖資料夾')
    p.add_argument('--html', required=True, help='報告 HTML，截圖寫成 src="evidence/<檔名>"')
    p.add_argument('--title', required=True)
    p.add_argument('--remote', default='gdrive')
    p.add_argument(
        '--private', action='store_true',
        help=f'資安類任務必用：放進不分享的 {PRIVATE_ROOT_DIR}/，轉檔後撤掉公開權限並確認；也可設 {PRIVATE_ENV}=1',
    )
    # 舊旗標：公開根資料夾本身已公開，只是不加權限擋不住繼承，改當成 --private
    p.add_argument('--no-public', action='store_true', help='同 --private（舊名）')
    args = p.parse_args(argv)
    args.private = args.private or args.no_public or os.environ.get(PRIVATE_ENV, '') not in ('', '0', 'false')
    upload(args)


if __name__ == '__main__':
    main(sys.argv[1:])
