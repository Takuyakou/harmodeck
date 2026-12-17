# 字のファイルの出どころ

| ファイル | 元 | 版 | ライセンス |
|---|---|---|---|
| `harmodeck-sans-*.woff2` | IBM Plex Sans・IBM Plex Sans JP (IBM Corp.) を R6 の design-system/type.css で切り出したサブセット。サブセットは改変版にあたり、OFL の予約名「Plex」を使えないため、書体の名前を「HarmoDeck Sans」「HarmoDeck Sans JP」に付け替えた(字の形・著作権表示・ライセンスの文は変えていない) | R6 fa048683fa | SIL Open Font License 1.1(`public/OFL-IBM-Plex-Sans.txt`) |
| `inter-latin-*.woff2`・`inter-latin-ext-*.woff2` | Fontsource の `@fontsource/inter`(Inter。The Inter Project Authors) | 5.3.0 | SIL Open Font License 1.1(`OFL-Inter.txt`) |
| `noto-sans-jp-japanese-*.woff2` | Fontsource の `@fontsource/noto-sans-jp`(Noto Sans JP) | 5.3.1 | SIL Open Font License 1.1(`OFL-Noto-Sans-JP.txt`) |
| `lv-symbols-*.woff2` | ♭ ♮ ♯(U+266D〜266F)は Fontsource の @fontsource/noto-sans-symbols(Noto Sans Symbols。The Noto Project Authors)5.3.0 から切り出した物。Ⅰ〜Ⅻ(U+2160〜216B)は、同じ太さの Inter(@fontsource/inter 5.3.0)の I・V・X の形を並べて作った物 | 5.3.0 | SIL Open Font License 1.1(`OFL-Noto-Sans-Symbols.txt`・`OFL-Inter.txt`) |
| `anton-latin.woff2` | Anton(The Anton Project Authors)の Latin サブセット。アプリでは「HarmoDeck Anton」の名で使う | 取得元の版は記録なし(v5 R6 候補 0832f5ee で追加) | SIL Open Font License 1.1(`OFL-Anton.txt`) |
| `fraunces-latin-variable.woff2` | Fraunces(The Fraunces Project Authors)の Latin 可変サブセット | 取得元の版は記録なし(v5 R6 候補 0832f5ee で追加) | SIL Open Font License 1.1(`OFL-Fraunces.txt`) |

太さは 400・600・700。Inter と Noto Sans JP のファイルの中身は変えていない。`lv-symbols` は、記号 3 字を切り出し、ローマ数字 12 字を Inter の形から作った物(字の名前は元の字と別の「LV Symbols」)。
