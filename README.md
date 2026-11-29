# Rusk for Visual Studio Code

`.rusk` ファイルの構文を色分けし、Rusk の CLI で整形とコンパイル診断を行う拡張です。初版は Rusk `0.1.0` で動作を確認しています。

## 導入

1. VS Code 1.85 以降を用意し、拡張が動く環境の `PATH` に `rusk` を用意します。Rusk の配布バイナリは Linux x86-64 用です。WSL で使う場合は、WSL 側に Rusk を導入し、VS Code で WSL 側のフォルダーを開きます。 [Rusk 0.1.0 の導入手順](https://rusklang.github.io/rusk/v0.1.0/getting-started/)
2. 拡張の [GitHub Releases](https://github.com/rusklang/rusk-vscode/releases/latest) から `.vsix` をダウンロードし、VS Code の **Install from VSIX…** で選びます。WSL で使う場合は、WSL に接続したウィンドウでインストールします。
3. 信頼済みのワークスペースで `.rusk` ファイルを開きます。設定 `rusk.executablePath` で実行ファイルのパスも指定できます。

## 使い方

- **Format Document** で編集中の内容を整形します。未保存の変更や新規ファイルも対象です。
- 保存するとコンパイル診断を更新します。**Rusk: Check File** でも保存済みのファイルを確認できます。
- **Problems** に表示されたエラーを選ぶと、ファイルの行と列に移動します。`include` 先のエラーは、そのファイルに表示します。
- 保存時の診断は `rusk.checkOnSave` で切り替えられます。

## 開発とパッケージ化

```bash
npm ci
RUSK_TEST_EXECUTABLE=/path/to/rusk npm test
npm run package
```

`RUSK_TEST_EXECUTABLE` には Rusk `0.1.0` の実行ファイルを指定します。拡張のバージョンに対応するタグを push すると、CI が公式配布版の Rusk で検証し、生成した `.vsix` を GitHub Releases に添付します。

## ライセンス

[MIT](LICENSE)
