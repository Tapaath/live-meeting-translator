# ตั้งค่า Firebase Realtime Database (ส่งคำแปลไปมือถือ)

ใช้ Firebase Realtime Database (Google) เป็นตัวกลางส่งคำแปลสดจากเครื่องห้องควบคุมไปมือถือผู้เข้าประชุม แพ็กเกจฟรี (Spark) ไม่ต้องผูกบัตร ใช้เวลาตั้งค่าประมาณ 10 นาที

## การไม่บันทึกข้อมูล
- ห้องหนึ่งมีช่องเก็บแค่ **บรรทัดล่าสุด 1 บรรทัด** (`final`) และ **ข้อความที่กำลังพูด** (`live`) ข้อความใหม่เขียนทับของเก่า ไม่มีการสะสม
- เมื่อกด **หยุด** ช่องข้อความถูกลบ เมื่อกด **ล้างหน้าจอ** หรือ **ปิดหน้าห้องควบคุม** ทั้งห้องถูกลบ (ใช้ `onDisconnect`)
- มือถือที่เข้าทีหลังไม่ได้ข้อความย้อนหลัง
- แพ็กเกจฟรี (Spark) ไม่มีระบบ backup อัตโนมัติของ Realtime Database อย่าเปิด backup หากอัปเกรดแพ็กเกจ

## ขั้นตอน

### 1. สร้างโปรเจกต์
1. เข้า <https://console.firebase.google.com> (login ด้วยบัญชี Google)
2. **Create a project** ตั้งชื่อ เช่น `tw-live-translate`
3. ปิด **Google Analytics** (ไม่จำเป็น) → **Create project**

### 2. เปิด Anonymous sign-in
1. เมนูซ้าย **Build → Authentication** → **Get started**
2. แท็บ **Sign-in method** → **Anonymous** → เปิด **Enable** → **Save**

(ใช้ระบุว่าเครื่องไหนเป็นเจ้าของห้อง เพื่อไม่ให้คนอื่นส่งข้อความปลอมเข้าห้อง)

### 3. สร้าง Realtime Database
1. **Build → Realtime Database** → **Create Database**
2. Location: **Singapore (asia-southeast1)**
3. เลือก **Start in locked mode** → **Enable**
4. แท็บ **Rules** วางทั้งหมดนี้แทนของเดิม แล้วกด **Publish**

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "rooms": {
      "$room": {
        ".read": true,
        ".write": "auth != null && (!data.exists() || data.child('owner').val() === auth.uid)",
        ".validate": "!newData.exists() || newData.child('owner').val() === auth.uid"
      }
    }
  }
}
```

ความหมาย: ไม่มีใครดูรายชื่อห้องทั้งหมดได้ มือถือที่รู้รหัสห้องอ่านได้อย่างเดียว และมีแค่เครื่องที่สร้างห้องเท่านั้นที่เขียนหรือลบห้องได้

### 4. คัดลอก config
1. ไอคอนเฟือง **Project settings** → แท็บ General → **Your apps** → ไอคอน **</>** (Web)
2. ตั้งชื่อ เช่น `live-translator` (ไม่ต้องติ๊ก Hosting) → **Register app**
3. คัดลอกก้อน `const firebaseConfig = { ... }` ทั้งหมด (ต้องมีบรรทัด `databaseURL`)
4. เปิดหน้าห้องควบคุม → ตั้งค่าข้อ 4 → ช่องทาง **Firebase Realtime Database** → วางในช่อง Firebase config

`apiKey` ของ Firebase ฝั่งเว็บไม่ใช่รหัสลับ ใส่ในหน้าเว็บได้ตามปกติ ความปลอดภัยอยู่ที่ Rules ในข้อ 3

### 5. ทดสอบ
1. เปิดหน้าห้องควบคุมที่ลงท้าย `?demo=1` → สถานะต้องขึ้น "เชื่อมต่อ Firebase แล้ว"
2. กด **มือถือ / QR** → สแกนด้วยมือถือ → เลือกภาษา → กด **เริ่มแปล** ต้องเห็นคำแปลบนมือถือ
3. ทดสอบมือถือที่ต่อ **Wi-Fi บริษัท** ด้วย ถ้าต่อไม่ได้ ให้ IT อนุญาตโดเมน `*.firebasedatabase.app`, `*.firebaseio.com` และ `identitytoolkit.googleapis.com`

## ข้อจำกัดของแพ็กเกจฟรี (Spark)
- เชื่อมต่อพร้อมกันได้ประมาณ 100 เครื่องต่อโปรเจกต์
- ปริมาณดาวน์โหลดต่อเดือนจำกัด (ใช้กับประชุมทั่วไปได้สบาย)
- ตรวจสอบตัวเลขล่าสุดที่หน้า Firebase pricing
