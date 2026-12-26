# TeeverHub

Улаанбаатарт яг одоо сул байгаа ачааны машиныг газрын зургаас олж, жолооч руу нь шууд залгах платформ.

| Хавтас | Юу вэ |
| --- | --- |
| `web/` | Хэрэглэгчийн вебсайт ба админ самбар (Next.js) |
| `driver/` | Жолоочийн Android апп (Expo) |
| `supabase/` | Өгөгдлийн сан, эрхийн дүрэм, тест |

## Ажиллуулж эхлэх

### 1. Supabase

1. [supabase.com](https://supabase.com) дээр шинэ төсөл нээнэ.
2. **SQL Editor** дотор `supabase/migrations/` хавтасны бүх файлыг нэрийнх нь дарааллаар нэг нэгээр нь ажиллуулна.
3. **Authentication > Sign In / Providers > Phone** хэсгийг асааж, SMS үйлчилгээгээ холбоно. Монголын үйлчилгээ ашиглах бол **Auth Hooks > Send SMS** ашиглана.
   SMS холбохоос өмнө туршихын тулд мөн хэсгийн **Test phone numbers** дээр `97699112233=123456` хэлбэрээр дугаар нэмж болно.
4. **Project Settings > API keys** хэсгээс URL, publishable key, secret key гурвыг авна.

Secret key нь өгөгдлийн санд бүрэн эрхтэй. Энэ репо нийтэд нээлттэй тул түлхүүрийг хэзээ ч файлд бичиж push хийж болохгүй.

### 2. Вебсайт

1. [vercel.com](https://vercel.com) дээр энэ репог импортолж, **Root Directory** дээр `web` гэж сонгоно.
2. `web/.env.example` доторх утгуудыг Environment Variables дээр оруулаад Deploy дарна.

### 3. Админ

1. Supabase-ийн **Authentication > Users > Add user** хэсэгт и-мэйл, нууц үгээр хэрэглэгч нэмнэ.
2. **SQL Editor** дээр ажиллуулна:

   ```sql
   insert into public.admins select id from auth.users where email = 'таны и-мэйл';
   ```

3. `<вебсайтын хаяг>/admin` руу орж нэвтэрнэ.

### 4. Жолоочийн апп

1. GitHub дээр **Settings > Secrets and variables > Actions > Variables** хэсэгт `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `WEB_URL` гурвыг нэмнэ. Энд secret key оруулахгүй.
2. **Actions > Driver APK > Run workflow** дарна.
3. Дууссаны дараа доод талын **Artifacts** хэсгээс `teeverhub-driver` файлыг татаж, задалж, утсандаа суулгана.

Энэ APK зөвхөн туршихад зориулагдсан. Google Play-д гаргахдаа өөрийн түлхүүрээр гарын үсэг зурсан хувилбар бүтээнэ, жишээ нь `npx eas-cli@latest build --platform android`.

## Түгээмэл өөрчлөлт

- **Машины төрөл нэмэх, нэр солих, нуух:** админ самбарын "Машины төрөл" хэсэгт хийнэ. Код өөрчлөх шаардлагагүй.
- **Газрын зураг:** OpenStreetMap-ийн нийтийн сервер бага ачаалалд зориулагдсан. Хэрэглээ өсвөл `NEXT_PUBLIC_TILE_URL`-д төлбөртэй үйлчилгээний хаяг оруулж, аппын `driver/src/lib/mapPage.ts` доторх хаягийг мөн солино.

## Хөгжүүлэлт

```sh
supabase start                                        # Docker шаардлагатай
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/rules.sql

cd web && cp .env.example .env.local && npm install && npm run dev
cd driver && cp .env.example .env && npm install && npx expo run:android
```

GitHub дээр **Actions > Driver on a device** нь аппыг виртуал Android утсан дээр ажиллуулж, нэвтрэлт, дэлгэц унтарсан үеийн байршил, дуудлагын сануулгыг шалгана.
