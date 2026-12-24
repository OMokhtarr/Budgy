# Release Notes

Play Console "What's new" text, one section per build, newest first.
Paste the release name and the block under the latest heading straight into the release form.
Play caps the release name at **50 characters** and each language at **500 characters**.
The release name is only shown in Play Console, never to users.

Before adding a section, raise `versionCode` (and `versionName` if it's a new version) in
`android/app/build.gradle`. The heading and release name use those two numbers.

---

## 1.0 (versionCode 18) — 2026-12-24

**Release name:** `18 (1.0)`

The Categories page fits the screen without scrolling (#87). No cloud change. Build with the same `.env.local` as
build 17 (`VITE_PRO_GATE=test`).

```
<en-US>
• The Categories page now fits your screen, so you see every category and account without scrolling
• Less empty space under your balance at the top
</en-US>
<ar>
• صفحة الفئات تناسب الآن شاشتك، فترى كل الفئات والحسابات من دون تمرير
• مساحة فارغة أقل تحت رصيدك في الأعلى
</ar>
```

---

## 1.0 (versionCode 17) — 2026-12-24

**Release name:** `17 (1.0)`

Budgy says when Google Play has a newer version (#85). Users first see the message when build 18 is out. No cloud
change. Build with the same `.env.local` as build 16 (`VITE_PRO_GATE=test`).

```
<en-US>
• Budgy now tells you when a new version is on Google Play. Tap Update to get it, or Later to be reminded the next day
</en-US>
<ar>
• يخبرك Budgy الآن عندما يتوفر إصدار جديد على Google Play. اضغط "تحديث" للحصول عليه، أو "لاحقًا" ليذكّرك في اليوم التالي
</ar>
```

---

## 1.0 (versionCode 16) — 2026-12-22

**Release name:** `16 (1.0)`

An edited line in Notes keeps its transaction, and only a sheet's top edge drags it closed (#82). No cloud change.
Build with the same `.env.local` as build 15 (`VITE_PRO_GATE=test`).

```
<en-US>
• Edit a line you already saved in Notes and it keeps its transaction. Tap Update to bring over the new amount, words, account or category
• Scrolling a list no longer closes its sheet by accident. To close a sheet, drag the bar at its top down or tap outside it
• Adding a transaction? Dragging inside the form no longer closes it
</en-US>
<ar>
• عدّل سطرًا حفظته في الملاحظات فتبقى معاملته كما هي. اضغط "تحديث" لينتقل إليها المبلغ أو الكلام أو الحساب أو الفئة الجديدة
• لم يعد تمرير القائمة يغلق النافذة بالخطأ. لإغلاقها، اسحب الشريط في أعلاها إلى الأسفل أو اضغط خارجها
• تضيف معاملة؟ لم يعد السحب داخل النموذج يغلقه
</ar>
```

---

## 1.0 (versionCode 15) — 2026-12-19

**Release name:** `15 (1.0)`

Notes reads the account on every line, and asks before saving an edited line twice (#80). No cloud change. Build
with the same `.env.local` as build 14 (`VITE_PRO_GATE=test`).

```
<en-US>
• Notes reads the account on every line: write "cib visa", "cash", "كاش", "بالفيزا" or a short name like "BM", and each line is saved on its own account
• Changed the account on a line you already saved? Budgy asks to move it instead of saving it twice
</en-US>
<ar>
• تقرأ الملاحظات الحساب في كل سطر: اكتب "فيزا" أو "كاش" أو "نقدي" أو "بالفيزا" أو اسمًا قصيرًا مثل "BM"، فيُحفظ كل سطر على حسابه
• غيّرت حساب سطر حفظته من قبل؟ يسألك Budgy لينقله بدل أن يحفظه مرتين
</ar>
```

---

## 1.0 (versionCode 14) — 2026-12-12

**Release name:** `14 (1.0)`

The Notes tab, with its home-screen shortcut (#77), and the add button kept in its corner (#76). Notes sync needs
the `notes` table migration, deployed 2026-12-12. Build with the same `.env.local` as build 13
(`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• New Notes tab: jot what you spend in one note a day, like "coffee 45, uber 120 visa". Budgy reads it on your phone, guesses the account and category, and you confirm each row with a tap
• Long-press the Budgy icon and tap Notes to start writing today's note straight away
• The add button no longer covers the amounts at the bottom of the Transactions list
</en-US>
<ar>
• تبويب ملاحظات جديد: دوّن ما تصرفه في ملاحظة واحدة لكل يوم، مثل "قهوة 45، أوبر 120 فيزا". يقرأها Budgy على هاتفك ويخمّن الحساب والفئة، ثم تؤكد كل بند بضغطة
• اضغط مطولًا على أيقونة Budgy ثم ملاحظات لتبدأ كتابة ملاحظة اليوم مباشرة
• لم يعد زر الإضافة يغطي المبالغ في أسفل قائمة المعاملات
</ar>
```

---

## 1.0 (versionCode 13) — 2026-12-02

**Release name:** `13 (1.0)`

A bank's balance includes the savings kept at it everywhere, and Where it's kept takes only fixed amounts (#74, #75).
Build 12 was only a version bump and has no notes of its own. Build with the same `.env.local` as build 11
(`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• Savings kept at a bank now count in its balance everywhere, including the account filter and the account list when adding a transaction
• Where it's kept: type an amount for each bank. Whatever you don't place stays in the savings account
</en-US>
<ar>
• تُحسب المدخرات المحفوظة في بنك ضمن رصيده في كل مكان، ومنها تصفية الحسابات وقائمة الحسابات عند إضافة معاملة
• مكان الاحتفاظ: اكتب مبلغًا لكل بنك، وما لا توزّعه يبقى في حساب المدخرات
</ar>
```

---

## 1.0 (versionCode 11) — 2026-12-02

**Release name:** `11 (1.0)`

Money back from the purchase itself, and savings kept at banks split per bank and per currency (#70, #71, #72).
Build with the same `.env.local` as build 10 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• Got money back for a purchase? Open it and tap Add money back. The list then shows what it cost and what it came to
• Savings and investments: tap the bank button on the card to split the money between your banks, each currency on its own
• A bank's balance includes the savings kept there, and your total counts them once, even when you filter to just that bank
</en-US>
<ar>
• استرددت مالًا عن عملية شراء؟ افتحها واضغط "إضافة مبلغ مُسترد"، فتعرض القائمة ما كلّفته وما أصبحت عليه
• المدخرات والاستثمارات: اضغط زر البنك على البطاقة لتوزيع المبلغ على بنوكك، كل عملة على حدة
• يشمل رصيد البنك المدخرات المحفوظة فيه، ويحسبها الإجمالي مرة واحدة، حتى عند تصفية هذا البنك وحده
</ar>
```

---

## 1.0 (versionCode 10) — 2026-12-02

**Release name:** `10 (1.0)`

Category currencies, taking money back off a purchase, and recording a changed account balance (#66, #67). Built with
the same `.env.local` as build 9 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• A category can have its own currency, like USD for a subscription; its budget and total show in it
• Got money back for a purchase? On the income or its bank text, tap Take off a purchase to lower what you spent
• Cashback that arrives in a bank text is now read as money in
• Changing an account's balance asks whether to add the difference as a transaction or fix the starting balance
• If an entry is saved to an account hidden from Transactions, Budgy says so and can show it
</en-US>
<ar>
• يمكن أن يكون للفئة عملتها الخاصة، مثل الدولار لاشتراك، وتظهر ميزانيتها ومجموعها بها
• استرددت مالًا عن عملية شراء؟ في الدخل أو رسالة البنك الخاصة به، اضغط "خصمها من مشتريات" ليقلّ ما أنفقته
• الكاش باك الذي يصل في رسالة البنك يُقرأ الآن كمبلغ وارد
• عند تغيير رصيد حساب يسألك Budgy: إضافة الفرق كمعاملة أم تصحيح الرصيد الافتتاحي
• إذا حُفظت معاملة في حساب مخفي من المعاملات، يخبرك Budgy ويمكنه إظهاره
</ar>
```

---

## 1.0 (versionCode 9) — 2026-12-02

**Release name:** `9 (1.0)`

Linking bank texts to transactions already added, undoing a repeat, and savings kept at a bank account. Built with the
same `.env.local` as build 8 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• A bank text that matches something you already added now says so on its card. Tap Link to join them, and Budgy remembers the shop's category
• Undo a repeat: tap Repeat on a transaction and choose Doesn't repeat
• Savings like Sadaqah can be kept at a bank account, whose balance then includes them and matches your bank
</en-US>
<ar>
• رسالة البنك التي تطابق معاملة أضفتها بالفعل تخبرك بذلك على بطاقتها. اضغط "ربط" لتربطهما، ويتذكر Budgy فئة المتجر
• تراجع عن التكرار: اضغط "تكرار" في المعاملة واختر "بدون تكرار"
• يمكن جعل مدخرات مثل الصدقة "محفوظة في" حساب بنكي، فيشملها رصيده ويطابق رصيد البنك
</ar>
```

---

## 1.0 (versionCode 8) — 2026-11-23

**Release name:** `8 (1.0)`

Entries dated ahead wait for their day, and upcoming card statements list their charges. Built with the same
`.env.local` as build 7 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

```
<en-US>
• Entries dated ahead, like a subscription starting next month, no longer change your balance before their day
• Credit card charges dated ahead stay out of Transactions and categories until their day; the card still counts them
• Tap an upcoming statement on the card page to see what's on it
</en-US>
<ar>
• المعاملات المؤرخة لاحقًا، مثل اشتراك يبدأ الشهر القادم، لم تعد تغيّر رصيدك قبل موعدها
• مشتريات بطاقة الائتمان المؤرخة لاحقًا لا تظهر في المعاملات والفئات حتى يومها، وتظل محسوبة على البطاقة
• اضغط على كشف قادم في صفحة البطاقة لترى ما عليه
</ar>
```

---

## 1.0 (versionCode 7) — 2026-11-22

**Release name:** `7 (1.0)`

Instalments from bank texts, and the credit card minimum payment and cash withdrawal fee. Built with the same
`.env.local` as build 6 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro. `READ_SMS` was approved
with build 6, which is live in Closed testing (2026-11-22), so the notes only cover what's new since.

```
<en-US>
• Confirm a credit card text as instalments, or start a plan at the instalment you're on
• Card minimum payment: the card page shows about how much it is, and reminders mention it
• Taking cash out on a credit card? Budgy offers to add the bank's fee
</en-US>
<ar>
• أكّد رسالة بطاقة الائتمان كأقساط، أو ابدأ الخطة من القسط الذي وصلت إليه
• الحد الأدنى للسداد: تعرض صفحة البطاقة قيمته التقريبية، وتذكره التذكيرات
• سحبت نقودًا ببطاقة الائتمان؟ يعرض Budgy إضافة رسوم البنك
</ar>
```

---

## 1.0 (versionCode 6) — 2026-11-21

**Release name:** `6 (1.0)`

Bank texts, the first release with `READ_SMS` in the main manifest. It can only roll out once Play approves the
Permissions Declaration Form (`TODO.md` → SMS import). Built with the same `.env.local` as build 4
(`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro.

Build 5 was uploaded to Closed testing as a draft and never released: `READ_SMS` made Play require a phone
radio and drop 4,508 devices. Build 6 marks it optional and replaces it, with the same notes.

```
<en-US>
• Bank texts: Budgy can read your bank's texts and turn them into transactions for you to review. Open the menu, then Bank texts, to turn it on
• Only texts from the bank senders you choose are read, and the messages never leave your phone
• Save several texts at once, combine them into one purchase, or mark money that came back
</en-US>
<ar>
• رسائل البنك: يستطيع Budgy قراءة رسائل البنك وتحويلها إلى معاملات تراجعها بنفسك. افتح القائمة ثم رسائل البنك لتفعيلها
• لا تُقرأ إلا رسائل أرقام البنوك التي تختارها، والرسائل نفسها لا تغادر هاتفك
• احفظ عدة رسائل معًا، أو ادمجها في عملية شراء واحدة، أو سجّل المبالغ المستردة
</ar>
```

---

## Next: the release that turns on Budgy Pro (raise versionCode first)

**Draft, not for a build yet.** Use it for the release built with `VITE_PRO_GATE=on`. Raise `versionCode` (and
`versionName`) first, then put them in this heading and the release name. Existing testers get promotional Pro
from the owner (`TODO.md`), so say that sync is now part of Budgy Pro.

```
<en-US>
• Budgy Pro is here: bank texts and sync across your phones are now part of Budgy Pro
• Start with a free trial, then choose monthly, yearly or lifetime
• Everything else stays free, including credit cards
• Your data stays on your phone. Without Pro, sync pauses and bank texts stop being read
</en-US>
<ar>
• وصل Budgy Pro: الرسائل المصرفية والمزامنة بين هواتفك أصبحت الآن ضمن Budgy Pro
• جرّبه مجانًا خلال فترة تجريبية، ثم اختر الاشتراك الشهري أو السنوي أو مدى الحياة
• كل ما عدا ذلك يبقى مجانيًا، ومنه بطاقات الائتمان
• تبقى بياناتك على هاتفك. وبدون Pro تتوقف المزامنة ولا تُقرأ الرسائل المصرفية
</ar>
```

---

## 1.0 (versionCode 4) — 2026-11-21

**Release name:** `4 (1.0)`

Credit cards: the due-date rule, the card page and instalments, with reminders for the next statement. Built with
the same `.env.local` as build 3 (`VITE_PRO_GATE=test`), so the notes don't mention Budgy Pro. Bank texts are still
left out of release builds.

```
<en-US>
• Credit cards: choose when payment is due, a day of the month or a number of days after the statement
• New card page: what's left to pay, this cycle's spending, and how long a purchase has before it's due
• Pay a card purchase in instalments: one instalment a month on your statement and in your budget, with optional automatic payments
• Card reminders before each due date, even if you don't open Budgy
</en-US>
<ar>
• بطاقات الائتمان: اختر موعد السداد، يومًا من الشهر أو عدد أيام بعد كشف الحساب
• صفحة جديدة للبطاقة: المتبقي للسداد، ومصروفات الدورة الحالية، والمدة المتاحة قبل استحقاق أي شراء
• ادفع مشتريات البطاقة بالتقسيط: قسط واحد شهريًا في كشف حسابك وفي ميزانيتك، مع دفع تلقائي اختياري
• تذكيرات البطاقة قبل كل موعد استحقاق، حتى إن لم تفتح Budgy
</ar>
```

---

## 1.0 (versionCode 3) — 2026-11-20

**Release name:** `3 (1.0)`

Recurring transactions, phone reminders, app lock and the new Settings. Budgy Pro is in this build but not
switched on (`VITE_PRO_GATE` isn't `on`), so the notes don't mention it. Build 2 (2026-11-19) got no notes of its
own, so these cover everything testers see since build 1. Bank texts are still left out of release builds.

```
<en-US>
• New: recurring transactions. Rent, salary and subscriptions come back on their day, added with one tap or automatically
• Phone reminders on the day a recurring transaction is due and before a credit card's due date
• Lock Budgy in Settings asks for your fingerprint, face or phone PIN when Budgy opens
• Hold a category to see its transactions
• Welcome slides and page tips, which you can replay from Settings
• Settings rearranged, and back now leaves menu pages
</en-US>
<ar>
• جديد: المعاملات المتكررة. الإيجار والراتب والاشتراكات تعود في يومها، وتُضاف بلمسة واحدة أو تلقائيًا
• تذكيرات على الهاتف في يوم استحقاق المعاملة المتكررة وقبل موعد سداد بطاقة الائتمان
• قفل Budgy في الإعدادات يطلب بصمتك أو وجهك أو رمز الهاتف عند فتح Budgy
• اضغط مطولًا على فئة لرؤية معاملاتها
• شرائح ترحيب ونصائح للصفحات، ويمكنك إعادة عرضها من الإعدادات
• إعدادات بترتيب جديد، وزر الرجوع يخرج من صفحات القائمة الآن
</ar>
```

---

## 1.0 (versionCode 1) — 2026-11-14

**Release name:** `1 (1.0)`

The first build for Play, going to internal testing and then the closed test (see
`docs/play-store.md`). There's nothing to compare it with, so the notes introduce the app instead of
listing changes. If a build 1 was already uploaded, raise `versionCode` to 2 and rename this heading.

SMS import is left out: `READ_SMS` is debug-only, so release builds don't have it. Credit cards were
added after the store listing text was written (2026-11-07), so the full descriptions in
`docs/play-store.md` don't mention them yet.

```
<en-US>
• Add a transaction in seconds: tap a category, type the amount, with a calculator keypad
• Accounts with live balances, transfers, savings and more than one currency
• Credit cards: limit, statement, what's left to pay, and due date reminders
• Debts: keep track of who owes you and whom you owe
• Overview: income, spending, trends and monthly budgets
• Works offline. Optional Google or Apple sign-in backs up and syncs your data
• English and Arabic, light and dark themes
</en-US>
<ar>
• أضف معاملة في ثوانٍ: اختر الفئة واكتب المبلغ، مع لوحة أرقام بآلة حاسبة
• حسابات بأرصدة مباشرة وتحويلات وادخار وعملات متعددة
• بطاقات الائتمان: الحد وكشف الحساب والمتبقي للسداد وتذكير بموعد الاستحقاق
• الديون: تابع من يدين لك ولمن تدين
• نظرة عامة: الدخل والمصروفات والاتجاهات والميزانيات الشهرية
• يعمل دون إنترنت، وتسجيل دخول اختياري عبر Google أو Apple لنسخ بياناتك احتياطيًا ومزامنتها
• العربية والإنجليزية، والوضعان الفاتح والداكن
</ar>
```
