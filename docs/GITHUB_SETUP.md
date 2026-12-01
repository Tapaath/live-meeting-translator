# คู่มือนำระบบขึ้น GitHub แบบละเอียด

คู่มือนี้พาตั้งแต่ยังไม่มีบัญชี GitHub จนได้ลิงก์ใช้งานจริง ใช้เวลาประมาณ 15-20 นาที ไม่ต้องเขียนโค้ด

**ส่วนที่ 1-3 ทำเหมือนกันทุกกรณี** แล้วเลือกปลายทางในส่วนที่ 4

| ปลายทาง | เหมาะกับ |
|---|---|
| **4A. GitHub Pages** | เริ่มใช้เร็วที่สุด ฟรี ไม่ต้องรอ IT (กรอก key ในหน้าเว็บ) |
| **4B. Azure Static Web Apps ต่อกับ GitHub** | ใช้งานจริงระยะยาว key อยู่ใน Azure ของบริษัท แก้โค้ดใน GitHub แล้ว Azure อัปเดตเอง |

---

## ส่วนที่ 1: เตรียมตัว

### 1.1 แตกไฟล์ zip
1. คลิกขวาที่ `live-meeting-translator.zip` → **Extract All...** → **Extract**
2. จะได้โฟลเดอร์ `live-meeting-translator` ข้างในมีไฟล์ `index.html`, `viewer.html` และโฟลเดอร์ `css`, `js`, `vendor`, `assets`, `docs`, `api`

> **จุดที่คนพลาดบ่อยที่สุด:** ตอนอัปโหลด ต้องอัป **ของข้างใน** โฟลเดอร์นี้ ไม่ใช่อัปตัวโฟลเดอร์ `live-meeting-translator` ทั้งก้อน
> ถ้าอัปทั้งก้อน `index.html` จะไปอยู่ชั้นที่สอง และลิงก์ GitHub Pages จะขึ้นหน้า 404

### 1.2 ตรวจว่าไม่มี key อยู่ในไฟล์
ระบบนี้ไม่เคยเขียน key ลงไฟล์ แต่ถ้าคุณเคยแก้ไฟล์เอง ให้ตรวจว่าไม่มีไฟล์ `api/local.settings.json` (ไฟล์ `local.settings.sample.json` ที่ว่างเปล่าอัปได้ตามปกติ)

---

## ส่วนที่ 2: สร้างบัญชี GitHub

ข้ามได้ถ้ามีบัญชีแล้ว

1. เข้า <https://github.com/signup>
2. กรอกอีเมล (แนะนำอีเมลบริษัท เพื่อส่งต่อให้ IT ดูแลได้ภายหลัง) ตั้งรหัสผ่าน และ **Username**
   Username จะเป็นส่วนหนึ่งของลิงก์ เช่น username `thaiwah-tod` จะได้ลิงก์ `https://thaiwah-tod.github.io/...`
3. ยืนยันอีเมลด้วยรหัสที่ GitHub ส่งมา
4. แนะนำให้เปิด **Two-factor authentication** ที่ Settings → Password and authentication

> **บัญชีส่วนตัวหรือองค์กร:** ถ้า IT ของ Thai Wah มี GitHub Organization อยู่แล้ว ให้ขอสร้าง repo ใน Organization นั้นแทน เพื่อไม่ให้ระบบผูกกับบัญชีของคนใดคนหนึ่ง

---

## ส่วนที่ 3: สร้าง repository และอัปโหลดไฟล์

### 3.1 สร้าง repository
1. Login แล้วกดเครื่องหมาย **+** มุมขวาบน → **New repository**
2. กรอก
   - **Owner:** บัญชีของคุณ หรือ Organization ของบริษัท
   - **Repository name:** `live-meeting-translator` (ชื่อนี้จะอยู่ในลิงก์ ใช้ภาษาอังกฤษตัวเล็กและขีดกลาง)
   - **Description:** Live meeting translation TH/EN to 7 languages
   - **Public / Private:**
     - **GitHub Pages (4A)** บนบัญชีฟรี ต้องเลือก **Public**
     - **Azure (4B)** เลือก **Private** ได้
   - **ไม่ต้อง** ติ๊ก Add a README / .gitignore / license (เรามีไฟล์เหล่านี้แล้ว ถ้าติ๊กจะทำให้ไฟล์ชนกัน)
3. กด **Create repository**

> Public หมายถึงคนนอกเห็น **โค้ด** ได้ แต่ไม่เห็น key หรือเนื้อหาการประชุม เพราะสิ่งเหล่านั้นไม่เคยอยู่ใน repo
> ถ้านโยบายบริษัทไม่อนุญาตให้โค้ดเป็นสาธารณะ ให้ใช้ 4B (Private) หรือใช้ GitHub แบบเสียเงินที่เปิด Pages บน Private ได้

### 3.2 อัปโหลดไฟล์ (วิธีง่ายที่สุด ผ่านหน้าเว็บ)
1. ในหน้า repo ที่เพิ่งสร้าง จะมีข้อความ *"Quick setup"* ให้คลิกลิงก์ **uploading an existing file**
   (ถ้าไม่เห็น: กด **Add file → Upload files**)
2. เปิด File Explorer เข้าไป **ข้างใน** โฟลเดอร์ `live-meeting-translator`
3. กด **Ctrl + A** เพื่อเลือกทุกอย่างข้างใน แล้ว **ลากไปวาง** ในกรอบของ GitHub
   - ใช้ **Chrome หรือ Edge** ระบบจะเก็บโครงสร้างโฟลเดอร์ (css/, js/, vendor/ ...) ให้ครบ
   - รอจนแถบโหลดของทุกไฟล์ขึ้นครบ (ทั้งหมดประมาณ 34 ไฟล์ 1 MB)
4. เลื่อนลงล่าง ช่อง **Commit changes** พิมพ์ `First upload` → เลือก **Commit directly to the main branch** → กด **Commit changes**
5. ตรวจผล: หน้าแรกของ repo ต้องเห็น `index.html`, `viewer.html`, `README.md` และโฟลเดอร์ `css`, `js`, `vendor`, `assets` อยู่ **ชั้นบนสุด**
   ถ้าเห็นแค่โฟลเดอร์ `live-meeting-translator` โฟลเดอร์เดียว แปลว่าอัปผิดชั้น ให้ลบ repo (Settings → Danger Zone → Delete) แล้วทำข้อ 3.1-3.2 ใหม่

> ไฟล์ `.nojekyll` และ `.gitignore` ขึ้นต้นด้วยจุด บางเครื่องจะไม่ถูกลากขึ้นไป ไม่เป็นไร ระบบทำงานได้แม้ไม่มีสองไฟล์นี้

---

## ส่วนที่ 4A: เปิดใช้ด้วย GitHub Pages

1. ในหน้า repo กด **Settings** (แถบบน ไอคอนเฟือง)
2. เมนูซ้าย → **Pages**
3. หัวข้อ **Build and deployment**
   - **Source:** Deploy from a branch
   - **Branch:** `main` และโฟลเดอร์ `/ (root)`
   - กด **Save**
4. รอ 1-3 นาที แล้วกดรีเฟรชหน้า Settings → Pages ด้านบนจะขึ้น
   **"Your site is live at `https://<username>.github.io/live-meeting-translator/`"**
   (ดูความคืบหน้าได้ที่แท็บ **Actions** งานชื่อ *pages build and deployment* ต้องเป็นเครื่องหมายถูกสีเขียว)
5. ทดสอบ
   - เปิด `https://<username>.github.io/live-meeting-translator/?demo=1` → กด **เริ่มแปล** ต้องเห็นคำแปลตัวอย่าง
   - ตั้งค่าข้อ 4 เลือกช่องทางมือถือ (Azure Web PubSub หรือ PeerJS) → กด **มือถือ / QR** → สแกนด้วยมือถือ ต้องเห็นคำแปลบนมือถือ
   - เปิดลิงก์ปกติ (ไม่มี `?demo=1`) → กด **เริ่มแปล** → อนุญาตไมค์ → ลองพูด

**ลิงก์ที่ใช้งาน**
| ใช้ทำอะไร | ลิงก์ |
|---|---|
| ห้องควบคุม (เครื่องผู้จัดประชุม) | `https://<username>.github.io/live-meeting-translator/` |
| ทดลองหน้าจอ | `.../live-meeting-translator/?demo=1` |
| มือถือผู้เข้าประชุม | ได้จากปุ่ม **มือถือ / QR** ทุกครั้ง (รหัสห้องเปลี่ยนได้) |

---

## ส่วนที่ 4B: Azure Static Web Apps ต่อกับ GitHub

ทำส่วนนี้แทน 4A เมื่อ IT สร้าง Azure Web PubSub และ Azure Translator ให้แล้ว (ดู [AZURE_SETUP.md](AZURE_SETUP.md))

1. Azure Portal → **Create a resource** → **Static Web App** → **Create**
2. ตั้งค่า
   - **Plan type:** Free
   - **Deployment details → Source:** **GitHub** → กด **Sign in with GitHub** → **Authorize**
   - **Organization / Repository / Branch:** เลือกบัญชีของคุณ, `live-meeting-translator`, `main`
   - **Build Presets:** Custom
   - **App location:** `/`
   - **Api location:** `api`
   - **Output location:** เว้นว่าง
3. **Review + create** → **Create**
   Azure จะเพิ่มไฟล์ `.github/workflows/azure-static-web-apps-....yml` เข้า repo ให้เอง และเริ่ม deploy ทันที (ดูได้ที่แท็บ Actions ใน GitHub)
4. ใส่ key ที่ Static Web App → **Settings → Environment variables** ตามตารางใน [DEPLOY_AZURE.md](DEPLOY_AZURE.md) ขั้นตอนที่ 2 (ต้องตั้ง `HOST_PIN` เสมอ)
5. เปิด URL `https://xxxx.azurestaticapps.net` ในหน้าตั้งค่าต้องเห็นกล่อง **Server บริษัท** สีฟ้า → ใส่ PIN → ทดสอบแบบเดียวกับ 4A ข้อ 5

ต่อจากนี้ ทุกครั้งที่แก้ไฟล์ใน GitHub (main) Azure จะ deploy ใหม่ให้อัตโนมัติภายในไม่กี่นาที

---

## ส่วนที่ 5: แก้ไขหรืออัปเดตในอนาคต

### แก้ไฟล์เดียวผ่านหน้าเว็บ
เปิดไฟล์ใน GitHub → ไอคอนดินสอ (Edit) → แก้ → **Commit changes**

### อัปเดตหลายไฟล์ (เช่น ได้ zip เวอร์ชันใหม่)
**วิธีหน้าเว็บ:** Add file → Upload files → ลากไฟล์ใหม่ที่ **ชื่อและตำแหน่งเดิม** ไปวาง ไฟล์เดิมจะถูกแทนที่ → Commit changes

**วิธีแนะนำสำหรับใช้ระยะยาว: GitHub Desktop** (ไม่ต้องใช้คำสั่ง)
1. ติดตั้งจาก <https://desktop.github.com> → Sign in ด้วยบัญชี GitHub
2. **File → Clone repository** → เลือก `live-meeting-translator` → เลือกที่เก็บในเครื่อง → **Clone**
3. ทุกครั้งที่จะอัปเดต: คัดลอกไฟล์ใหม่ทับลงในโฟลเดอร์ที่ clone ไว้
4. กลับมาที่ GitHub Desktop จะเห็นรายการไฟล์ที่เปลี่ยน → พิมพ์ข้อความสั้น ๆ ช่อง Summary เช่น `Update theme` → **Commit to main** → **Push origin**

### วิธีคำสั่ง (สำหรับ IT)
โฟลเดอร์ใน zip ยังไม่มีประวัติ git (โฟลเดอร์ `.git` ไม่ได้รวมอยู่ใน zip) จึงเริ่มด้วย `git init`:
```bash
cd live-meeting-translator
git init -b main
git add -A
git commit -m "Initial upload"
git remote add origin https://github.com/<username>/live-meeting-translator.git
git push -u origin main
```

---

## ส่วนที่ 6: แก้ปัญหาที่พบบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| ลิงก์ขึ้น **404 There isn't a GitHub Pages site here** | รอ 2-3 นาทีหลังกด Save / ตรวจว่า Branch = main และ root / ตรวจว่า `index.html` อยู่ชั้นบนสุดของ repo |
| หน้าเว็บขึ้นแต่ไม่มีสี ไม่มีปุ่มทำงาน | อัปโหลดไม่ครบ ตรวจว่ามีโฟลเดอร์ `css`, `js`, `vendor`, `assets` ใน repo |
| ในหน้า Settings → Pages ไม่มีตัวเลือก Branch | repo เป็น Private บนบัญชีฟรี เปลี่ยนเป็น Public (Settings → General → Danger Zone → Change visibility) หรือใช้ 4B |
| อัปเดตไฟล์แล้วหน้าเว็บยังเป็นแบบเก่า | รอ deploy เสร็จในแท็บ Actions แล้วกด **Ctrl + F5** |
| กดเริ่มแปลแล้วไมค์ไม่ทำงาน | ต้องเปิดผ่าน `https://` เท่านั้น (เปิดไฟล์จากเครื่องตรง ๆ จะใช้ไมค์ไม่ได้) และอนุญาตไมค์ที่ไอคอนกุญแจหน้า URL |
| GitHub บอกว่าไฟล์ใหญ่เกินไป | หน้าเว็บอัปได้ไฟล์ละไม่เกิน 25 MB ระบบนี้ไฟล์ใหญ่สุดประมาณ 0.6 MB ถ้าเจอข้อนี้แปลว่าลากไฟล์อื่นติดไปด้วย |
| ใน 4B: Actions ขึ้นสีแดง | เปิดงานที่ล้มเหลวดู log ส่วนมากเกิดจาก App location / Api location ไม่ตรง (`/` และ `api`) แก้ได้ในไฟล์ workflow ใน `.github/workflows/` |

---

## ส่วนที่ 7: ก่อนใช้ในประชุมจริง

- [ ] ทดสอบ `?demo=1` บนจอโปรเจกเตอร์ของห้องประชุมจริง
- [ ] ทดสอบสแกน QR ด้วยมือถือที่ต่อ **Wi-Fi บริษัท** (ถ้า PeerJS ต่อไม่ได้ แปลว่าเครือข่ายบล็อก WebRTC ให้ใช้ Azure Web PubSub)
- [ ] ทดลองพูดไทยสลับอังกฤษ 5 นาที ตรวจความแม่นของชื่อเฉพาะ แล้วเพิ่มคำใน Phrase list
- [ ] ให้ผู้พูดภาษาเวียดนาม เขมร พม่า ตรวจคำแปลตัวอย่างอย่างน้อยภาษาละ 1 คน
- [ ] บุ๊กมาร์กลิงก์ห้องควบคุมไว้ในเครื่องที่ใช้ประจำห้องประชุม
