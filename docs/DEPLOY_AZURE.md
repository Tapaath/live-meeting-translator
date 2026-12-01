# ติดตั้งบน Microsoft Azure (แทน GitHub)

ทางที่แนะนำคือ **Azure Static Web Apps** ซึ่งให้ 3 อย่างที่ GitHub Pages ให้ไม่ได้:

1. **เก็บ key ไว้ที่ server** ผู้จัดประชุมไม่ต้องกรอก key ใน browser แค่ใส่ PIN
2. **โค้ดและข้อมูลอยู่ใน Azure subscription ของบริษัท** ไม่ต้องเปิด repo สาธารณะ
3. **ล็อกให้เข้าได้เฉพาะบัญชี Thai Wah** (Entra ID) ได้ถ้าต้องการ

โปรเจกต์นี้มีโฟลเดอร์ `api/` (Azure Functions) ที่ทำหน้าที่ออก token อายุสั้นให้หน้าเว็บอยู่แล้ว เมื่อ deploy บน Static Web Apps หน้าเว็บจะตรวจเจอ server เองอัตโนมัติ
ไฟล์ชุดเดียวกันนี้ยังใช้กับ GitHub Pages ได้เหมือนเดิม (ถ้าไม่มี `api/` ระบบจะกลับไปใช้ key ที่กรอกใน browser)

---

## ภาพรวม

```
ผู้จัดประชุม (Edge/Chrome)                     Azure (subscription บริษัท)
┌─────────────────────────┐   PIN    ┌────────────────────────────────────┐
│ index.html  ห้องควบคุม  │ ───────▶ │ Static Web App                     │
│                         │ ◀─────── │   /api/speech-token  (token 10 นาที)│
│                         │  token   │   /api/pubsub        (URL ห้อง)     │
└───────────┬─────────────┘          │   /api/translate     (โหมดฟรี)     │
            │ เสียง                   │   Environment variables = keys     │
            ▼                         └────────────────────────────────────┘
      Azure AI Speech ──▶ คำแปล ──▶ Azure Web PubSub ──▶ มือถือผู้เข้าประชุม (viewer.html)
```

---

## สิ่งที่ต้องขอจาก IT

| รายการ | Tier แนะนำ | หมายเหตุ |
|---|---|---|
| Resource group เช่น `rg-tw-live-translate` | - | Region: Southeast Asia |
| **Azure AI Speech** | S0 (หรือ F0 ทดลอง) | ดู [AZURE_SETUP.md](AZURE_SETUP.md) ข้อ 1 |
| **Azure Web PubSub** | Free_F1 (ทดลอง) / Standard_S1 | ข้อ 3 |
| Azure AI Translator (ถ้าใช้โหมดฟรี) | F0 | ข้อ 2 |
| **Azure Static Web Apps** | Free (หรือ Standard ถ้าต้องล็อกด้วย Entra ID) | ขั้นตอนด้านล่าง |
| สิทธิ์ Contributor ใน resource group ให้ผู้ดูแลระบบนี้ | - | หรือให้ IT เป็นคน deploy |

---

## ขั้นตอนที่ 1: สร้าง Static Web App

1. Azure Portal → **Create a resource** → ค้นหา **Static Web App** → **Create**
2. ตั้งค่า
   - Resource group: ตัวเดียวกับข้างบน
   - Name: เช่น `tw-live-translate`
   - Plan type: **Free** (ล็อกด้วย Entra ID ได้เฉพาะ **Standard**)
   - Deployment details → Source: **Other** (ไม่ใช้ GitHub)
3. **Review + create** → **Create**
4. เปิด resource → หน้า **Overview** จะเห็น URL เช่น `https://xxxx-xxxx.azurestaticapps.net`

> ถ้าบริษัทใช้ **Azure DevOps** อยู่แล้ว เลือก Source = Azure DevOps แทนได้ ทุกครั้งที่แก้โค้ดใน Azure Repos ระบบจะ deploy ให้อัตโนมัติ

## ขั้นตอนที่ 2: ใส่ key เป็น Environment variables

Static Web App → **Settings → Environment variables** → Production → เพิ่มทีละตัว แล้วกด **Apply**

| Name | Value |
|---|---|
| `SPEECH_KEY` | KEY 1 ของ Azure AI Speech |
| `SPEECH_REGION` | `southeastasia` |
| `PUBSUB_CONNECTION_STRING` | Connection string ของ Web PubSub |
| `PUBSUB_HUB` | `livetranslate` |
| `HOST_PIN` | PIN สำหรับผู้จัดประชุม เช่น 6 หลัก (**ควรตั้งเสมอ**) |
| `TRANSLATOR_KEY` | (ถ้ามี) KEY 1 ของ Translator |
| `TRANSLATOR_REGION` | (ถ้ามี) `southeastasia` |

ตัวไหนไม่ใส่ ฟีเจอร์นั้นจะกลับไปให้กรอกในหน้าเว็บแทน

**ทำไมต้องมี PIN:** ถ้าไม่มี PIN ใครที่รู้ URL ก็ขอ Speech token ไปใช้ได้ ซึ่งกินโควตาและค่าใช้จ่ายของบริษัท ส่วนมือถือผู้เข้าประชุมไม่ต้องใช้ PIN และทำได้แค่ดูห้องเท่านั้น

## ขั้นตอนที่ 3: Deploy ไฟล์ขึ้นไป (ไม่ใช้ GitHub)

ต้องมี [Node.js](https://nodejs.org) (LTS) ในเครื่องที่ deploy

1. Static Web App → **Overview → Manage deployment token** → Copy
2. แตกไฟล์โปรเจกต์ เปิด PowerShell ในโฟลเดอร์ `live-meeting-translator` แล้วรัน

```powershell
npx @azure/static-web-apps-cli deploy ./ --api-location ./api --api-language node --api-version 20 --env production --deployment-token "<วาง token ที่นี่>"
```

3. รอ 1-3 นาที เปิด URL ของ Static Web App จะเห็นกล่อง **Server บริษัท** สีฟ้าในหน้าตั้งค่า แปลว่าเชื่อมต่อสำเร็จ

แก้ไขโค้ดครั้งต่อไป รันคำสั่งเดิมซ้ำได้เลย (deployment token ห้ามแชร์ ถ้ารั่วให้กด Reset ในหน้าเดียวกัน)

## ขั้นตอนที่ 4: ทดสอบ

1. เปิด `https://<your-app>.azurestaticapps.net/?demo=1` → ใส่ PIN → กด **มือถือ / QR** → สแกนด้วยมือถือ → กด **เริ่มแปล** ต้องเห็นคำแปลตัวอย่างบนมือถือ
2. เปิด `https://<your-app>.azurestaticapps.net/` (ไม่มี demo) → ใส่ PIN → **เริ่มแปล** → พูดทดสอบทั้งไทยและอังกฤษ

---

## ล็อกให้เข้าได้เฉพาะพนักงาน Thai Wah (ทางเลือก)

ต้องใช้ **Standard plan** และให้ IT ทำ App registration ใน Entra ID

1. Entra ID → **App registrations** → New registration
   Redirect URI (Web): `https://<your-app>.azurestaticapps.net/.auth/login/aad/callback`
2. สร้าง Client secret แล้วเพิ่ม Environment variables `AAD_CLIENT_ID` และ `AAD_CLIENT_SECRET`
3. เพิ่มส่วนนี้ใน `staticwebapp.config.json` (แทน `<TENANT_ID>`)

```json
"auth": {
  "identityProviders": {
    "azureActiveDirectory": {
      "registration": {
        "openIdIssuer": "https://login.microsoftonline.com/<TENANT_ID>/v2.0",
        "clientIdSettingName": "AAD_CLIENT_ID",
        "clientSecretSettingName": "AAD_CLIENT_SECRET"
      }
    }
  }
},
"routes": [
  { "route": "/viewer.html", "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/css/*",       "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/js/*",        "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/vendor/*",    "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/assets/*",    "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/api/config",  "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/api/pubsub",  "allowedRoles": ["anonymous", "authenticated"] },
  { "route": "/*",           "allowedRoles": ["authenticated"] }
],
"responseOverrides": {
  "401": { "redirect": "/.auth/login/aad", "statusCode": 302 }
}
```

ผลลัพธ์: หน้าห้องควบคุมและ API ที่ใช้ key ต้อง login ด้วยบัญชีบริษัท ส่วนหน้ามือถือยังเปิดได้โดยไม่ต้อง login (เผื่อแขกหรือพนักงานโรงงานที่ไม่มีบัญชี) ถ้าต้องการล็อกมือถือด้วย ให้ลบบรรทัด `/viewer.html` และ `/api/pubsub` ออก

`routes` ชุดนี้ให้แทนที่ `routes` เดิมในไฟล์ และควรทดสอบในบัญชีทดลองก่อนใช้จริง

---

## ใช้ร่วมกับ Teams / SharePoint

- **ห้องควบคุม** ให้เปิดใน **Edge หรือ Chrome** โดยตรง อย่าเปิดเป็นแท็บใน Teams เพราะ Teams desktop มักไม่ให้สิทธิ์ไมโครโฟนและการแชร์เสียงกับเว็บในแท็บ
- **ลิงก์มือถือ (viewer)** โพสต์ใน chat ของ meeting หรือเพิ่มเป็นแท็บ **Website** ใน Teams channel ได้
- **ประชุม Teams ออนไลน์:** เปิด Teams บนเว็บ (teams.microsoft.com) ใน Edge แล้วเลือกแหล่งเสียง "เสียงประชุมออนไลน์" แชร์แท็บนั้นพร้อมเสียง
- **SharePoint:** ใช้ทำหน้าลิงก์หรือปุ่มไปยังระบบได้ แต่ **ใช้ host ตัวระบบไม่ได้** เพราะ SharePoint Online ไม่รันไฟล์ HTML/JavaScript ที่อัปโหลด (ไฟล์จะถูกดาวน์โหลดแทนการเปิด)

## ทางเลือกอื่นใน Microsoft ที่พิจารณาแล้ว

| ทางเลือก | ใช้ได้ไหม | เหตุผล |
|---|---|---|
| **Azure Static Web Apps** | **แนะนำ** | ฟรี มี HTTPS มี API เก็บ key ล็อก Entra ID ได้ |
| Azure Storage static website | ได้ แต่ไม่แนะนำ | ไม่มี API ต้องกรอก key ใน browser เหมือน GitHub Pages |
| Azure App Service | ได้ | เกินความจำเป็น และมีค่าใช้จ่ายรายเดือน |
| SharePoint Online | ไม่ได้ | ไม่รัน HTML/JS ที่อัปโหลด |
| Power Apps / Power Pages | ไม่เหมาะ | ไม่รองรับการส่งเสียงแบบ stream แบบต่อเนื่องไป Speech |
| Teams Premium (live translated captions) | ได้ เฉพาะประชุม Teams | ไม่ต้องสร้างอะไร แต่ต้องมี license และไม่ครอบคลุมประชุมในห้องที่ไม่ได้เปิด Teams |
