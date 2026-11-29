# Rusk for Visual Studio Code

`.rusk` ファイルの構文を色分けし、Rusk の CLI で整形とコンパイル診断を行う拡張です。初版の動作確認には Rusk `0.0.1-gamma.4` を使います。

## 導入

1. VS Code 1.85 以降を用意し、拡張が動く環境の `PATH` に `rusk` を用意します。γ4 の配布バイナリは Linux x86-64 用です。WSL で使う場合は、VS Code で WSL 側のフォルダーを開き、WSL 側に Rusk を導入します。[Rusk γ4 の導入手順](https://shogo314.github.io/rusk_c/v0.0.1-gamma.4/getting-started/)
2. VS Code の **Install from VSIX…** で拡張の `.vsix` を選びます。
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

`RUSK_TEST_EXECUTABLE` には γ4 の実行ファイルを指定します。タグ `v0.1.0` のような拡張のリリースでは、CI が γ4 で検証し、生成した `.vsix` を GitHub Releases に添付します。

## ライセンス

[MIT](LICENSE)
