# TeeverHub

Улаанбаатарт яг одоо сул байгаа ачааны машиныг газрын зургаас олж, жолооч руу нь шууд залгах платформ.

| Хавтас | Юу вэ |
| --- | --- |
| `web/` | Хэрэглэгчийн вебсайт ба админ самбар (Next.js) |
| `driver/` | Жолоочийн Android апп (Expo) |
| `supabase/` | Өгөгдлийн сан, эрхийн дүрэм, тест |

## Компьютер дээрээ үзэх

Supabase, Vercel бүртгэл шаардлагагүй. Зөвхөн [Node.js](https://nodejs.org) хэрэгтэй.

- **Windows:** `TeeverHub.cmd` файл дээр хоёр дарна. Зогсоохдоо нээгдсэн цонхыг хаана.
- **Утаснаас үзэх (Windows):** `TeeverHub-utas.cmd` дээр хоёр дарна. Цонхонд гарах "Утаснаас" хаягийг ижил Wi-Fi дээрх утасны хөтчид бичнэ. Тэр сүлжээний бусад хүн ч нээж чадна.
- **Бусад:** `cd web && npm install && npm run demo`
- **Жинхэнэ өгөгдлийн сантай (Windows):** `web/.env.local` дотор Supabase-ийн гурван утгыг оруулаад `TeeverHub-supabase.cmd` дээр хоёр дарна. Туршилтын горимыг эхлээд хаана.

Вебсайт http://localhost:3000, админ самбар http://localhost:3000/admin хаягт нээгдэнэ. Админы нэвтрэх нэр, нууц үг нь ажиллуулсан цонхонд гарна, асаах бүрд шинэчлэгдэнэ.

Жолооч, дуудлага бүгд зохиомол. Залгасан жолооч 20 секундийн дараа "тохирч", 3 минутын дараа дахин сул болно. Оруулсан өөрчлөлт хадгалагдахгүй, дахин асаах бүрд шинээр эхэлнэ. Жолоочийн апп энэ горимд ажиллахгүй. Хэрэглэгчээр нэвтрэхэд SMS явахгүй, дурын 8 оронтой дугаар, `123456` кодоор орно.

## Ажиллуулж эхлэх

### 1. Supabase

1. [supabase.com](https://supabase.com) дээр шинэ төсөл нээнэ.
2. Supabase-ийн **Connect > Session pooler** хаягийг хуулж, нууц үгээ орлуулаад GitHub дээр **Settings > Secrets and variables > Actions > Secrets** хэсэгт `SUPABASE_DB_URL` нэрээр нэмнэ.
3. GitHub дээр **Actions > Deploy database > Run workflow** дарна. Өгөгдлийн сан өөрөө үүснэ. Цаашид `supabase/migrations/` дотор шинэ файл нэмэгдэх бүрд дахин дарна.
4. **Project Settings > API keys** хэсгээс URL, publishable key, secret key гурвыг авна.

Secret key нь өгөгдлийн санд бүрэн эрхтэй. Энэ репо нийтэд нээлттэй тул түлхүүрийг хэзээ ч файлд бичиж push хийж болохгүй.

### 2. Вебсайт

1. [vercel.com](https://vercel.com) дээр энэ репог импортолж, **Root Directory** дээр `web` гэж сонгоно.
2. `web/.env.example` доторх утгуудыг Environment Variables дээр оруулаад Deploy дарна.

**Жинхэнэ жолоочгүйгээр үзүүлэх:** `NEXT_PUBLIC_ONLINE_DEMO=1` гэж оруулбал Supabase шаардлагагүй. Сайт зохиомол жолоочтой, "Туршилт" гэсэн тэмдэгтэй ажиллаж, утас руу залгахгүй. Нэвтрэлт, админ самбар хаалттай, хайлтын системд гарахгүй. Жинхэнэ болгохдоо энэ утгыг устгаж, Supabase-ийн гурван утгыг оруулаад дахин Deploy хийнэ.

### 3. Нэвтрэх код, SMS

SMS үйлчилгээгүйгээр туршихын тулд Supabase-ийн **Authentication > Sign In / Providers > Phone** хэсгийг асааж, **Test phone numbers** дээр `97699112233=123456` хэлбэрээр өөрийн дугаарыг нэмнэ.

Жинхэнэ SMS илгээхдээ:

1. SMS үйлчилгээ үзүүлэгчээс API түлхүүр авна, жишээ нь CallPro (MessagePro).
2. Supabase-ийн **Authentication > Hooks > Send SMS** дээр `<вебсайтын хаяг>/api/sms-hook` хаягийг HTTPS төрлөөр нэмж, үүссэн нууц түлхүүрийг хуулна.
3. Vercel дээр `SMS_URL`, `SMS_SUCCESS`, `SMS_HOOK_SECRET` утгуудыг оруулж, дахин Deploy хийнэ. Жишээ нь `web/.env.example` дотор бий.

### 4. Админ

1. Supabase-ийн **Authentication > Users > Add user** хэсэгт и-мэйл, нууц үгээр хэрэглэгч нэмнэ.
2. **SQL Editor** дээр ажиллуулна:

   ```sql
   insert into public.admins select id from auth.users where email = 'таны и-мэйл';
   ```

3. `<вебсайтын хаяг>/admin` руу орж нэвтэрнэ.

### 5. Жолоочийн апп

1. GitHub дээр **Settings > Secrets and variables > Actions > Variables** хэсэгт `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `WEB_URL` гурвыг, аппын газрын зурагт `HIHI_KEY`-г нэмнэ. Энд secret key оруулахгүй.
2. **Actions > Driver APK > Run workflow** дарна.
3. Дууссаны дараа доод талын **Artifacts** хэсгээс `teeverhub-driver` файлыг татаж, задалж, утсандаа суулгана.

#### Дэлгэцийг утсан дээр шууд харж хөгжүүлэх

1. Утсан дээрээ [TeeverHub-dev.apk](https://github.com/Orgil1221/PorterHub/releases/download/driver-dev/TeeverHub-dev.apk) татаж суулгана. **TeeverHub Dev** гэсэн тусдаа апп болж орно.
2. Аппыг нээгээд **Load embedded bundle** дарвал зохиомол өгөгдөлтэй хувилбар компьютергүйгээр ажиллана.
3. Өөрчлөлтийг шууд харахын тулд компьютер дээр `TeeverHub-app.cmd` дээр хоёр дарна (бусад системд `cd driver && npm install && EXPO_PUBLIC_DEMO=1 npx expo start --dev-client`). Жинхэнэ өгөгдөлтэй ажиллуулах бол `driver/.env.example`-ийг `.env.local` болгож хуулаад утгуудыг нь бөглөнө. Утас, компьютер нэг Wi-Fi дээр байх ёстой. Гарч ирсэн QR кодыг утасныхаа камераар уншуулна.

Шинэ APK нь зөвхөн суурь сан нэмсэн, хассан эсвэл `app.json` өөрчилсөн үед хэрэгтэй: **Actions > Driver dev app > Run workflow**.

Энэ APK зөвхөн туршихад зориулагдсан. Google Play-д гаргахдаа өөрийн түлхүүрээр гарын үсэг зурсан хувилбар бүтээнэ, жишээ нь `npx eas-cli@latest build --platform android`.

## Түгээмэл өөрчлөлт

- **Машины төрөл нэмэх, нэр солих, нуух:** админ самбарын "Машины төрөл" хэсэгт хийнэ. Код өөрчлөх шаардлагагүй.
- **hihi.mn газрын зураг:** `NEXT_PUBLIC_HIHI_KEY`-д hihi.mn-ийн нийтийн түлхүүр (`hihi_pk_...`) оруулбал вебсайт түүний газрын зургийг үзүүлнэ. Жолоочийн аппад `driver/.env.local` доторх `EXPO_PUBLIC_HIHI_KEY`-д оруулна. Түлхүүргүй эсвэл ачаалахгүй үед OpenStreetMap гарна. "Хаанаас тээвэрлэх вэ?" хайлт мөн энэ түлхүүрээр ажиллана.
- **3D машин:** загварууд `web/tools/trucks.mjs` дотор бий. `npm run trucks` бүгдийг, `npm run trucks -- kran` нэгийг нь дахин зурна. Шинэ загварын кодыг `web/lib/types.ts`-ийн `DRAWN`, ангиллыг `web/lib/fleet.ts`-д нэмнэ. Загваргүй төрөл портероор харагдана.
- **Газрын зураг:** OpenStreetMap-ийн нийтийн сервер бага ачаалалд зориулагдсан. Хэрэглээ өсвөл `NEXT_PUBLIC_TILE_URL`-д төлбөртэй үйлчилгээний хаяг оруулж, аппын `driver/src/lib/mapPage.ts` доторх хаягийг мөн солино.

## Хөгжүүлэлт

```sh
supabase start                                        # Docker шаардлагатай
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/rules.sql

cd web && cp .env.example .env.local && npm install && npm run dev
cd driver && cp .env.example .env && npm install && npx expo run:android
```

GitHub дээр **Actions > Driver on a device** нь аппыг виртуал Android утсан дээр ажиллуулж, нэвтрэлт, дэлгэц унтарсан үеийн байршил, дуудлагын сануулгыг шалгана.
