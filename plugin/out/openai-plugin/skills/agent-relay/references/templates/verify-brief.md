# 查核 <WP id>（查核者：<agent>，不可與產出者相同）
先讀 <$W>/common-rules.md 並遵守。

待查核檔：<$W>/<wp>-xxx.md|csv
做法：逐列打開來源 URL，確認內容與該列敘述一致。不要重新蒐集、不要改原檔。
輸出：<$W>/verify-<wp>-<agent>.csv，欄位 row_id,claim,status(verified|unverified|wrong),note,checked_url
最後一行寫統計：verified/unverified/wrong 數量與 wrong 比例。
