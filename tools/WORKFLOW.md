# RALLY LAB 2.0 本機作業與驗收

從專案根目錄操作。下列命令由處理影片的代理執行。將路徑與場次名稱換成該次素材。工作檔放入獨立暫存目錄，交付目錄若已存在則另取版本名。不要覆寫或自動發布。

## 環境

本機啟動器優先使用 Codex Python 與 Node 套件目錄，也支援 RALLY_PYTHON、NODE_PATH 與 RALLY_FONT。在新環境可用 Python 3.12、Node 22 以上、ffmpeg（libx264、AAC）、ffprobe，並安裝依賴。Mac 預設使用 STHeiti Medium，其他平台以 RALLY_FONT 指向有繁體中文字形的字型。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
export RALLY_PYTHON="$PWD/.venv/bin/python"
npm install --prefix tools --no-save @napi-rs/canvas
```

## 1. 全片初查

```sh
video="/path/to/new.MOV"
work=$(mktemp -d)
./rallylab survey "$video" "$work/survey"
```

看 source.json 的片長、時間、幀率與方向校正後尺寸。逐張檢視每半秒一格的總覽，每張 12 秒，結合 audio.csv 的原片秒和聲音強度找回合。無聲片靠畫面判讀。注意鄰場聲和假動作，不用聲峰推定拍數。找出短發失誤和片頭片尾可能漏掉的球。核對人員、換邊、日期。原始檔時間如為 UTC，轉成拍攝地當地日期後再用。

## 2. 逐格查證

依全片初查建立 $work/rough.json，最小結構為 `{"rows":[{"start":1.5,"end":6}]}`。可分批執行以限制磁碟用量。

```sh
./rallylab evidence "$video" "$work/rough.json" "$work/frames"
```

每回合前後各多取 15 格供查證。PNG 檔名為原片絕對影格，除以 30 得原片秒。rally-NNN.json 提供亮點差分和方向連續的球路候選。逐段交叉核對球拍、球心、揮拍人與聲音，剔除衣物、燈光和別場的球。查看候選以外的畫面，特別是發球、快速殺球和落點。範圍不足就擴大重取。依發球觸球與死球修正半開區間，不把查證用的額外影格剪進成片。

固定側拍可在 rough.json 增加下列 calibration 物件，以下為格式示意。依當場縮放至 960 寬的畫面量取軀幹、鞋子垂直範圍與各球衣、鞋子 RGB 上下界，shirts 需列四人。會另產生 feet.json 候選。用原片逐段查誤認、換邊、重疊、腳下標記漂移，在各回合內截取修正。鏡頭移動時分段重校。無合適顏色分割時直接逐格標註。

```json
{"torso":[160,240],"feet":[270,320],"shoes":[[110,120,140],[255,255,255]],"shirts":{"甲":[[0,40,110],[75,145,255]]}}
```

## 3. 判讀和校正

依 [完整格式](../format.txt) 編寫 $work/draft.json。逐拍核驗球員、球種、觸球時間、離拍初段球心、腳下位置及完整球路。比較來球和出球方向、拍面位置和同步聲音，可細化觸球時刻至小數格，秒數保留至少四位小數。從發球權、界線和可見落地情況判讀得分，無把握留空並註明。每回合寫具體戰術字幕，逐人撰寫有回合依據的復盤。

依 format.txt 第三節逐回合比對原片。先看前一拍、接球位置和到位時間，再看末拍意圖、球落地或死球以及下一回合發球。分辨被迫救球、可控的常規回球失敗與主動搶攻失分。壓迫造成的受迫回球只記施壓者一次。無法歸責時以「末拍待核」記錄缺口。逐球寫 reason，標明 keyShot、player 與 check。分類不靠球種或速度門檻推算。主動失誤與非受迫性失誤一律待複核。不要為了補齊類別製造案例。

依該片球場標線已知距離和畫面像素換算 px/m，在近、遠側各取參考，按擊球站位深度內插。更換鏡位須重做。記錄校正依據，無法可靠校正或來球沿鏡頭軸向時省略該拍 scale，填 review。水平反向或間隔過大時拆段，只採第一段。完整取樣存 ball，初段證據存 samples。網站 speed.js 的平面平均估速不適用於本流程。

tools/measure.py 依本次側拍的模型，將垂直位移扣除 4.2t² 公尺的經驗近似值，再沿初段方向擬合 s(t) = s₀ + ln(1 + kvt)/k，採 soft-L1 損失與阻力先驗。視角不同時須重新判斷適用性。少於 4 點、位移過短、首點太晚或誤差超過 5 px 等不可靠結果不出速度。只有 4 點、誤差超過 3 px、阻力達 0.315 或初速超過 190 km/h 會自動列為待複核。其他遮擋、深度或觸球疑點主動填 review。對每一筆缺值或警示再次查看原片。

## 4. 交付與驗收

```sh
./rallylab finish "$video" "$work/draft.json" "新場次名稱"
```

- 工具重算逐拍數值與 cutFrame，用網站同一個 analysis.js 驗證匯入，產生 JSON、CSV，套用 overlay.js，輸出兩版 H.264 影片。以原片比例、寬 1280、30 fps 輸出，有聲來源保留 AAC。檢查影格總數、片長、聲軌。僅測試資料時才用 --no-video。
- 對照原片，抽查首末回合、跳剪、發球失誤、殺球、接殺及待複核片段。檢查中文字、比分和發球方、球速卡、ms、LIVE 提示、LAB 色環與球路是否準時且跟對人，確認錄音同步。重新調整有錯的標記再輸出。檢查 JSON 與 CSV 拍數一致。若網站程式有改動，用隔離測試環境測原片搭配 JSON 匯入及重新開啟。
- 核對 finish 的六類合計與回合數、個人歸屬、待複核及未計分回合。抽查每種出現的分類，逐球 CSV、首頁與個別頁面須對應同一事件。檢查 LAB 的關鍵拍序、分類、球員與待複核提示。報告各類數量，另列末拍待核的回合編號。
- 交付四個檔案連結，列出回合數、總拍數、有初速的拍數、殺球和接殺數、片長、待複核及限制。保留原片與既有場次。
- 修改流程工具後，執行 `./rallylab test`。若本機有 IMG_0005/RallyLab.json，應重現其全部初速、接殺間隔、阻力和誤差。這只驗證結果可重現，無法驗證絕對真實球速。

## 5. 公開新場次

適用於擁有者交給本專案 Codex 分析且未要求保密的新比賽。這一步由 Codex 在驗收完成後執行。網站單獨匯入仍只保存在使用者瀏覽器。未公開的影片、草稿和工作檔放在網站目錄外。建議將第 4 步的輸出目錄改為 "$work/finished"。每次完整 finish 都會在忽略的 .rally-work/renders 下留下四檔校驗值。

1. 確認 origin 是 ethan0228/badmintan，取得最新 main。檢查遠端與本機差異及其他待提交工作，避免推送無關提交。必要時用獨立乾淨的工作樹處理。驗收時核對分析欄位、檔案內文與影片，排除私人路徑、未剪片段、原片中繼資料、額外附件或內嵌原片。確認兩版確有各自的特效及剪輯。
2. 執行 `./rallylab prepare-publication "$work/finished"`。工具依 public-matches.json 產生下一個公開目錄並複製驗證過的四個檔案。來源可以有額外工作檔，它們不會被複製。缺少驗證紀錄、檔案被替換、影片過大或同名時先解決原因。必要時重跑 finish，不可手動偽造收據或拿原片補檔。
3. 以工具輸出的實際目錄名設定 game，例如 match-004。執行下列命令，確認暫存區只有本場四檔與清單的一筆新增。不可整批加入目錄、強制推送或覆蓋舊場次。

```sh
git add -- public-matches.json "$game/RallyLab.json" "$game/Shots.csv" "$game/LIVE.mp4" "$game/LAB.mp4"
git diff --cached --name-status
git diff --cached -- public-matches.json
```

4. 確認無誤後提交本場，核對 origin/main 到 HEAD 僅含預期更新，再執行 `git push origin main`。確認遠端提交及 GitHub Pages 部署成功。開啟 https://ethan0228.github.io/badmintan/ 及該站的 ?match=場次目錄，核對新卡片、四個下載連結、球員統計、逐拍跳轉和 LIVE／LAB 切換，再回報公開網址。部署未成功時明確說明進度。

## 6. 影片複核與統計

在首頁「回合與路徑」點「複核這一球」，或開啟個別場次，在逐球索引篩選「待複核」。影片下方可重播、慢放、逐格檢查，再選分類、關鍵球員和得分方。確認後會重新計算後續比分、得分率、回合分類及球員統計。「保留待複核」可暫存未定案的判讀。末拍待核不指派球員，得分待確認不加分。選「已複核」可再檢視或還原原判。球速估計的複核標記獨立保留。

## 7. 從網站發布已確認回合

在 https://ethan0228.github.io/badmintan/ 的公開場次完成複核後，展開「發布到 GitHub」。清單僅包含當前場次已儲存且確認的本機判讀。前兩場共用頁面，依目前播放的場次分開發布。保留待核、末拍不明、未計分與本機私有比賽均不會發布。

### Mac 免輸入憑證

本機版使用已登入 ethan0228 的 GitHub CLI。只聆聽 127.0.0.1:38527。手動模式在 Finder 雙擊專案根目錄的 RALLY LAB.command，發布期間保留終端機視窗，關閉後停止。預設使用此 Mac 上的 ~/.local/node/bin/node 與 ~/.local/bin/gh。可用 node tools/mac-publisher.cjs --check 唯讀核對帳號、儲存庫權限和分析檔。

在一般瀏覽器開啟 https://ethan0228.github.io/badmintan/archive.html?match=IMG_0005&pair=1 。建議用 Chrome。展開「發布到 GitHub」並按「配對這台 Mac」，若有提示，允許網站存取本機網路。確認自己剛才發出配對請求，對照網站和 macOS 視窗的六位數，完全相同才允許。配對本身不會發布內容。每次僅允許一個瀏覽器設定檔，新配對取代舊配對。之後在相同瀏覽器可直接發布，無需 GitHub token。無痕模式、清除網站資料、換瀏覽器或解除後須重新配對。登入失效時在 Mac 用 gh auth login 重新登入。

瀏覽器 IndexedDB 儲存不可匯出、僅用於簽署複核請求的本機金鑰。Mac 只記錄對應公開金鑰，GitHub 憑證由 CLI 管理。服務只接受指定來源簽署的單次請求，會重新核對帳號、公開場次、回合時間、得分歸屬和 GitHub 檔案版本。只允許更新 ethan0228/badmintan 的 main 分支 public-rulings.json。可在連線狀態選「解除 Mac 配對」，清除瀏覽器及 Mac 上的配對資料。配對碼不符或非本人發起時請取消。

### 其他裝置

可展開「其他裝置 · 單次 GitHub 授權」。以 ethan0228 在 GitHub 建立短效 Fine-grained personal access token，選 Only select repositories 中的 badmintan，僅開啟 Contents 的 Read and write。請自行妥善保管，勿傳給代理、寫入檔案或貼到對話。僅在上方正式網址的發布面板輸入，點「連線 GitHub」。此頁面只在記憶體中使用憑證，不寫入瀏覽器儲存或 Git。離開或重新整理後須重新連線。結束時可中斷連線，必要時在 GitHub 撤銷憑證。

核對清單後按「發布到 GitHub」。網站只更新 main 上的 public-rulings.json，儲存場次與回合編號、起訖秒、分類、球員索引（依陣容從 0 起算）及得分方。原片、私人筆記、影片字幕、原始評語及分析來源檔均不改動。首頁與個別場次讀取公開判讀後重算統計，網站的逐球 CSV 和分析 JSON 下載會合併修正。同一球若有新版，請重新整理再核對。提交成功後等候 GitHub Pages 部署，顯示已公開後其他使用者重新整理即可看到。若部署逾時，先檢查提交和 Pages 狀態，不需反覆發布。

後續維護或新增場次前先同步遠端 main，保留網站寫入的 public-rulings.json 以及所有既有場次。網站發布以外的複核仍留在本機。本機匯入場次使用 IndexedDB，清除網站資料前請自行備份。

維護網頁時執行 node tools/test_mac_publisher.cjs、node tools/test_publish.cjs、node tools/test_rulings.cjs、node tools/test_dashboard.cjs 及 node tools/test_review.cjs。以隔離瀏覽器確認公開場次與本機匯入都能複核、重新載入、匯出、還原，第二場的報分校準仍保留。
