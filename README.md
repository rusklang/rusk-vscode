# Rusk for Visual Studio Code

`.rusk` ファイルの構文を色分けし、Rusk の CLI で整形とコンパイル診断を行う拡張です。

**対応する Rusk は 0.3 系（0.3.x）です。** 同じ系列内で Rusk のパッチ版を更新しても、通常は拡張を更新する必要はありません。拡張は本体と独立して採番し、機能追加や不具合修正があるときにリリースします。

## 導入

VS Code 1.85 以降を使います。構文の色分けだけなら拡張をインストールするだけで使えます。整形や診断を使う場合は、[Rusk 本体の導入手順](https://rusklang.github.io/rusk/v0.3.2/)も参照してください。

### VSIX をインストールする

1. [最新のリリース](https://github.com/rusklang/rusk-vscode/releases/latest) を開き、**Assets** から末尾が `.vsix` のファイル（例 `rusk-0.2.2.vsix`）をダウンロードします。解凍は不要です。
2. VS Code で作業フォルダーを開きます。**WSL で使う場合**は、先に [WSL 拡張](https://code.visualstudio.com/docs/remote/wsl) で接続し、ウィンドウ左下に `WSL` とディストリビューション名が表示されていることを確認します。
3. `Ctrl+Shift+X`（macOS は `⌘⇧X`）で「拡張機能」を開き、一覧上部の **…** → **VSIX からのインストール…**（Install from VSIX…）を選びます。
4. ダウンロードした `.vsix` を選択します。再読み込みを求められたら、ウィンドウを再読み込みします。
5. 拡張機能の一覧で **Rusk** がインストール済みになっていることを確認します。WSL の場合は、WSL 側の一覧に表示されることを確認してください。

メニューが見つからない場合は、`F1` でコマンドパレットを開き、`VSIX` と入力して [Install from VSIX](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix) を選びます。

### 整形と診断を確認する

1. VS Code の統合ターミナルで `rusk --version` を実行します。WSL では WSL 側に Rusk を導入してください。実行ファイルが `PATH` にない場合は、VS Code の設定で `rusk.executablePath` に実行ファイルの絶対パスを指定します。
2. 信頼済みの作業フォルダーで `main.rusk` を作成し、次のコードを保存します。

   ```rusk
   let n=42;wt n;
   ```

3. 右下の言語モードが **Rusk** になっていることを確認し、`F1` から **Format Document**（ドキュメントのフォーマット）を実行します。`let n = 42;` と `wt n;` の 2 行に整形されます。
4. もう一度保存し、`F1` から **Rusk: Check File** を実行します。「エラーはありません」と表示されれば準備完了です。

## 使い方

- `trait`、`impl`、`where`、`#[derive(...)]`、`Self::Item`、閉区間 `..=`、標準ライブラリの型とトレイトなどを色分けします。旧版の `SegTree` などの移行先は[移行ガイド](https://github.com/rusklang/rusk/blob/v0.3.0/docs/migration-0.3.md)を参照してください。
- **Format Document** で編集中の内容を整形します。未保存の変更や新規ファイルも対象です。
- 保存するとコンパイル診断を更新します。**Rusk: Check File** でも保存済みのファイルを確認できます。
- **Problems** に表示されたエラーを選ぶと、ファイルの行と列に移動します。`include` 先のエラーは、そのファイルに表示します。
- 保存時の診断は `rusk.checkOnSave` で切り替えられます。

診断には `rusk transpile` を使い、出力形式は Rusk の既定値に任せます。生成物は一時ディレクトリに書き出し、検査後に削除します。整形と診断には Crumb も Clang も不要です。リンク時や実行時のエラーは検出しません。

### トレイトの診断を試す

```rusk
fn double<T>(x: T) -> T where T: Add<T, Output = T> {
    return x + x;
}
wt double(21);
```

`where T: Add<T, Output = T>` を削除して保存すると、`+` の位置に不足している制約が表示されます。宣言元やオーバーロードの候補が実ファイルにある場合は「問題」パネルの関連情報から移動できます。コンパイラ内蔵の標準ライブラリの位置はメッセージに表示します。

## 開発とパッケージ化

```bash
npm ci
RUSK_TEST_EXECUTABLE=/path/to/rusk npm test
npm run package
```

`RUSK_TEST_EXECUTABLE` には Rusk 0.3 系の実行ファイルを指定します。CI は公開済みの 0.3 系の正式版を取得し、各版で整形・診断・構文のテストを実行します。新しいパッチ版を確認するときは GitHub Actions の **Test and package** を手動実行できます。拡張のバージョンに対応するタグを push すると、検証後に `.vsix` を GitHub Releases に添付します。

標準ライブラリの型とトレイトの一覧を更新するときは、`RUSK_TEST_EXECUTABLE=/path/to/rusk node tools/update-grammar.js` を実行します。生成された文法は拡張に同梱され、利用時に CLI は不要です。

## ライセンス

[MIT](LICENSE)
