# trains-on-the-diagram

走るダイヤグラム。時刻表（GTFS）から描いたダイヤグラムの上を、列車が走ります。

時間を縦（下が未来）、駅を横にとり、現在時刻の横線を線路に見立てています。線より上はすでに走った区間、下はこれからの予定です。

[作品を開く](https://trains-on-the-diagram.structure-and-representation.com/)

## 見かた

- 塗りつぶしの列車は走行中、白抜きは停車中です。線の上側が下り、下側が上りです。
- 太い線は、通過駅のある列車です。
- 上下にドラッグするか、スライダーで時刻を動かせます。
- 開いたときは、日本時間の現在時刻と、その日のダイヤから始まります。ダイヤは「平日／土休日」の2種類で、東京さくらトラム（都電荒川線）だけは「平日／土曜／休日」の3種類です。

## 紙工作版

[紙工作版を開く](https://trains-on-the-diagram.structure-and-representation.com/papercraft/)

同じデータを、机の上の紙の模型として見せる版です（`papercraft/`）。

- 蛇腹に折った時刻表の紙が、手前（これから）から奥（すでに走った時間）へ流れます。平面版と同じく、画面の上が過去、下が未来です。
- 赤い糸が「いま」で、糸の上に立つ紙の列車が、いま走っている列車です。屋根の矢が進行方向です。
- 始発の列車は紙から起き上がり、終点に着いた列車は紙にたたまれます。
- 路線を切り替えると、駅名標がたたまれて、新しい路線の駅名標が立ち上がります。
- 列車をクリックすると、その列車を中央に据えて追いかける見下ろし視点になり、右下の小窓に列車からの目線が映ります。小窓をタップすると2つの視点が入れ替わります。このとき、線路ぎわに進行方向を向いた駅名標が立ちます。何もないところをクリックするか「全体に戻る」で全体表示に戻ります。
- 「全路線」を選ぶと、時間の軸を外して、6路線の「いま」の糸だけを奥行きに並べます。横は実距離の比率です（大江戸線の全長を横幅いっぱいにとっています）。列車をクリックすると、その路線の時刻表が開きます。1路線の画面から切り替えるときは、駅名標と列車がたたまれてから全路線の紙が出ます。
- 列車が1本も走っていない路線には、「始発前」「本日の運行は終了」の札が立ちます。
- 上りと下りの列車がすれ違えるよう、糸の奥と手前に約0.6分ぶんずらして置いています。

紙の表現には [xikhar/papercraft](https://github.com/xikhar/papercraft)（MIT License、Copyright (c) 2026 Shikhar）を使っています。`papercraft/lib/` と `papercraft/harness.js` は同リポジトリのバージョン0.7.0のファイルをそのまま置いたもので、ライセンスは `papercraft/LICENSE-papercraft.txt` にあります。この作品のための部品（時刻表の紙、列車、駅名標）は `papercraft/scene.js` に書いています。three.js はjsDelivrから読み込みます。

## 動かし方

`data.json` を `fetch` で読むので、ローカルではHTTPサーバー越しに開きます。

```sh
python3 -m http.server 8000
# http://localhost:8000/ を開く
```

## データ

このページと `data.json` は、以下の著作物を改変して利用しています。

東京都交通局・公共交通オープンデータ協議会、東京都交通局 鉄道関連情報、クリエイティブ・コモンズ・ライセンス 表示4.0国際（https://creativecommons.org/licenses/by/4.0/deed.ja）

- データセット：https://ckan.odpt.org/dataset/train-toei （2026年11月20日版を使用）
- 改変の内容：GTFSの時刻表から、路線ごとの駅の並びと各列車の着発時刻を取り出し、描画用のJSONにまとめています。駅の間隔は緯度経度から計算しています。
- 対象：浅草線、三田線、新宿線、大江戸線、日暮里・舎人ライナー、東京さくらトラム（都電荒川線）
- 取得元：https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip

GTFSの元ファイルはこのリポジトリに含めていません。`data.json` を作り直すときは、次のようにします。

```sh
mkdir -p gtfs && cd gtfs
curl -L -o toei.zip "https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip"
unzip -o toei.zip -d data && cd ..
python3 scripts/build.py gtfs/data data.json
```

祝日の一覧は `index.html` の `HOLIDAYS` に書いてあります。GTFSを更新したときは、`calendar_dates.txt` に合わせて書き換えます。

## 描き方についての注意

- 列車の位置は時刻表からの推定です。駅の発時刻と次駅の着時刻のあいだを等速で補間しています。
- 駅の間隔は、駅の緯度経度から求めた直線距離です。営業キロとは少しずれます。
- 列車種別はデータにないため、停車駅の飛び方から「通過駅あり」とだけ判定しています。
- 大江戸線は、6の字の運行を1本の軸に伸ばしているので、都庁前が2回出ます。

## 着想

時間を下向きにとり、現在時刻の線の上を列車が走る構成は、The New York Times「[How 2 M.T.A. Decisions Pushed the Subway Into Crisis](https://www.nytimes.com/interactive/2018/05/09/nyregion/subway-crisis-mta-decisions-signals-rules.html)」（2018年）の図に着想を得ています。
