# Translation brief (ja / ko / zh-Hans / zh-Hant)

Product: a Vietnam investment site-selection platform for foreign investors (FDI), run with Vietnamese provincial investment promotion agencies (IPA).

Source: `src/lib/i18n/en.ts` (the English dictionary, ~744 keys). Vietnamese reference: `src/lib/i18n/vi.ts`.

## Rules

1. Output file exports `Partial<Record<MessageKey, string>>` exactly like the existing stub in your target file. Same keys as `en.ts`, in the same order. Translate **every** key.
2. Keep every `{placeholder}` exactly (same names, same count). Keep HTML entities, URLs, email addresses, codes (e.g. `PL.V02.01`, `VN_ADMIN_2025_07`, `INQ-…`, `T04`), units (km, km², m², ha, MVA, kWh, VND, USD, %) and numbers unchanged.
3. Vietnamese proper names (provinces, agencies, laws such as "Luật Đầu tư 2020") stay in Vietnamese; you may add a short translation in parentheses the first time it matters for meaning.
4. Register: concise, professional B2B UI, like an investment-promotion portal. Buttons are short imperatives. No marketing tone.
5. Terminology (keep consistent):
   - province → ja 省, ko 성, zh-Hans 省, zh-Hant 省
   - industrial park / zone → ja 工業団地, ko 산업단지, zh-Hans 工业园区, zh-Hant 工業區
   - inquiry → ja 問い合わせ, ko 문의, zh-Hans 咨询, zh-Hant 諮詢
   - release (data release) → ja データ公開版, ko 데이터 릴리스, zh-Hans 数据发布版本, zh-Hant 資料發布版本
   - steward / reviewer (internal data roles) → ja データ管理者 / レビュー担当, ko 데이터 관리자 / 검토자, zh-Hans 数据管理员 / 审核员, zh-Hant 資料管理員 / 審核員
   - IPA → keep "IPA"
6. zh-Hans uses Simplified characters and mainland usage; zh-Hant uses Traditional characters and Taiwan usage (資料, 網路, 檔案).
7. Do not invent information that is not in the English source.

## Verify

`C:/Users/tranb/AppData/Local/Temp/bun-node-a7733435c/bun.exe test tests/features/i18n-locales.test.ts` must pass for your locale (keys ⊆ en, placeholders identical, no empty strings, full coverage). Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` (filter to your file). Format: `node_modules/.bin/biome format --write <your file>`.
