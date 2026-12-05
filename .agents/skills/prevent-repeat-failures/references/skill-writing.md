# Skill 寫作規則

新增或改寫 `plugin/skills/` 的 SKILL.md 與 references 時套用。

1. **description 是觸發入口**：一句寫做什麼，接著寫使用者會怎麼說（主要觸發詞放前面，同義詞併成一組），最後寫哪些情況改用哪個 skill。範例見 `request-feature` 的 description。
2. **每一步有完成條件**：寫出可檢查的結果；達成後才讀下一步或下一個階段檔。
3. **部分路徑才用到的內容放 references**：範本、長表格、特定情境的細則各自成檔，SKILL.md 留一行連結並寫何時讀。
4. **指令與程式行為以腳本、工具輸出為準**：SKILL.md 寫何時跑、看哪個結果，參數與判斷規則留在腳本與 `--help`，需要時指過去。
5. **用正面寫法**：寫要做什麼、做到什麼程度。禁令只留給授權與資料安全這類護欄，並附上該改做的事。
6. **只留會改變決策的句子**：AGENTS.md、[共用流程](../../../../plugin/docs/ai-human-review-workflow.md) 或其他 skill 已有的規則，用連結指過去；模型本來就會做的句子刪掉。

本文件管「怎麼寫」；改完「怎麼驗」見 [Skill 行為驗證](skill-validation.md)。參考 [mattpocock/skills](https://github.com/mattpocock/skills) 的 `writing-for-agents`（MIT License）與 [pstack authoring a skill](https://github.com/cursor/plugins/blob/main/pstack/skills/poteto-mode/playbooks/authoring-a-skill.md)，依島島流程改寫。
