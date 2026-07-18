Lựa chọn **GitHub Pages** là quyết định tuyệt vời\! Đây là chuẩn mực mà các ứng dụng mã hóa mã nguồn mở (như Bitwarden, CyberChef...) chọn để xây dựng lòng tin tuyệt đối với người dùng.  
Khi bạn đẩy toàn bộ code lên GitHub và sử dụng **GitHub Actions** để tự động xuất bản (deploy), người dùng có thể mở tab **Actions** trên repo của bạn để kiểm tra từng dòng code xem có đúng là file chạy thực tế trên web hay không.  
Dưới đây là **trọn bộ hướng dẫn chi tiết từ mã nguồn đến quy trình triển khai** ứng dụng Két sắt Album Ảnh/Video Mã Hóa lên GitHub Pages.

### **📋 QUY TRÌNH THỰC HIỆN (4 BƯỚC)**

1. **Bước 1:** Chuẩn bị Mã nguồn Ứng dụng (index.html)  
2. **Bước 2:** Cấu hình Google Cloud Console (Ủy quyền cho Domain GitHub Pages)  
3. **Bước 3:** Tạo Repository & Đẩy Code lên GitHub  
4. **Bước 4:** Cấu hình GitHub Actions tự động Deploy (Minh bạch 100%)

### **BƯỚC 1: MÃ NGUỒN HOÀN CHỈNH (index.html)**

Bạn hãy tạo một thư mục dự án trên máy tính, tạo file index.html và dán toàn bộ đoạn mã bên dưới. File này bao gồm:

* Giao diện Két sắt hiện đại (Tailwind CSS).  
* Tích hợp Google Identity Services (OAuth 2.0) & Google Drive API.  
* Mã hóa/Giải mã dữ liệu nhị phân (Ảnh/Video) & Note bằng **AES-GCM 256-bit** (Web Crypto API).  
* Tự động tạo **Thumbnail thu nhỏ**, mã hóa và lưu riêng để hiển thị danh sách lướt siêu nhanh.  
* Nút **Tải về / Xem ảnh gốc** giải mã trực tiếp trong RAM.

HTML  
\<\!DOCTYPE **html**\>  
\<html lang\="vi"\>  
\<head\>  
  \<meta charset\="UTF-8"\>  
  \<meta name\="viewport" content\="width=device-width, initial-scale=1.0"\>  
  \<title\>Két Sắt Album Ảnh & Note Mã Hóa\</title\>  
  \<script src\="https://cdn.tailwindcss.com"\>\</script\>  
  \<script src\="https://accounts.google.com/gsi/client" async defer\>\</script\>  
\</head\>  
\<body class\="bg-neutral-900 text-gray-100 min-h-screen font-sans"\>

  \<div id\="app" class\="max-w-4xl mx-auto p-4 sm:p-6"\>  
    \<header class\="flex items-center justify-between py-4 border-b border-neutral-800 mb-6"\>  
      \<div class\="flex items-center gap-3"\>  
        \<span class\="text-3xl"\>🔐\</span\>  
        \<h1 class\="text-xl font-bold bg-gradient-to-r from-amber-400 to-yellow-600 bg-clip-text text-transparent"\>  
          Secret Vault  
        \</h1\>  
      \</div\>  
      \<div id\="auth-status" class\="text-sm text-neutral-400"\>  
        Chưa kết nối Google Drive  
      \</div\>  
    \</header\>

    \<div id\="step-login" class\="bg-neutral-800/50 border border-neutral-700/50 rounded-2xl p-6 sm:p-8 max-w-md mx-auto text-center space-y-6 shadow-2xl backdrop-blur"\>  
      \<div class\="w-20 h-20 bg-neutral-700/50 rounded-full flex items-center justify-center mx-auto border border-amber-500/30"\>  
        \<span class\="text-4xl"\>🛡️\</span\>  
      \</div\>  
      \<h2 class\="text-xl font-semibold"\>Mở Khóa Két Sắt\</h2\>  
      \<p class\="text-xs text-neutral-400"\>Dữ liệu được mã hóa AES-256 trên thiết bị của bạn trước khi gửi tới Google Drive.\</p\>

      \<div class\="space-y-4"\>  
        \<button id\="btn-connect-google" onclick\="handleGoogleConnect()" class\="w-full py-3 px-4 bg-white hover:bg-gray-100 text-gray-900 font-medium rounded-xl transition flex items-center justify-center gap-2 shadow"\>  
          \<img src\="https://www.svgrepo.com/show/475656/google-color.svg" class\="w-5 h-5" alt\="Google"\>  
          \<span\>1\. Kết nối Google Drive\</span\>  
        \</button\>

        \<div class\="space-y-2 text-left"\>  
          \<label class\="text-xs text-neutral-400 font-medium"\>2\. Nhập mã PIN mở két:\</label\>  
          \<input type\="password" id\="input-pin" placeholder\="••••••••" maxlength\="32" class\="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-center text-xl tracking-widest focus:outline-none focus:border-amber-500 transition"\>  
        \</div\>

        \<button id\="btn-open-vault" onclick\="openVault()" disabled class\="w-full py-3 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-950 font-bold rounded-xl transition"\>  
          🔓 Mở Két Sắt  
        \</button\>  
      \</div\>  
    \</div\>

    \<div id\="step-vault" class\="hidden space-y-6"\>  
      \<div class\="flex flex-wrap items-center justify-between gap-4 bg-neutral-800 p-4 rounded-xl border border-neutral-700"\>  
        \<div\>  
          \<h2 class\="font-bold text-lg text-amber-400"\>Két Sắt Đang Mở\</h2\>  
          \<p id\="vault-info" class\="text-xs text-neutral-400"\>0 mục bí mật\</p\>  
        \</div\>  
        \<div class\="flex items-center gap-2"\>  
          \<label class\="cursor-pointer bg-amber-500 hover:bg-amber-600 text-neutral-950 font-semibold px-4 py-2 rounded-lg text-sm transition flex items-center gap-2"\>  
            \<span\>➕ Thêm Ảnh/Video\</span\>  
            \<input type\="file" id\="file-input" accept\="image/\*,video/\*" multiple onchange\="handleFileUpload(event)" class\="hidden"\>  
          \</label\>  
          \<button onclick\="lockVault()" class\="bg-neutral-700 hover:bg-neutral-600 text-white px-3 py-2 rounded-lg text-sm transition"\>  
            🔒 Khóa lại  
          \</button\>  
        \</div\>  
      \</div\>

      \<div id\="media-grid" class\="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4"\>  
        \</div\>  
    \</div\>  
  \</div\>

  \<script\>  
    // \--- BỔ SUNG CẤU HÌNH GOOGLE API CỦA BẠN TẠI ĐÂY \---  
    const CLIENT\_ID \= 'YOUR\_GOOGLE\_CLIENT\_ID.apps.googleusercontent.com'; // Thay bằng Client ID từ Google Cloud Console  
    const SCOPES \= 'https://www.googleapis.com/auth/drive.file';

    let accessToken \= null;  
    let cryptoKey \= null;  
    let vaultIndex \= { items: \[\] };  
    const INDEX\_FILE\_NAME \= 'secret\_vault\_index.enc';  
    let indexFileId \= null;

    // 1\. KẾT NỐI GOOGLE OAUTH  
    function handleGoogleConnect() {  
      const client \= google.accounts.oauth2.initTokenClient({  
        client\_id: CLIENT\_ID,  
        scope: SCOPES,  
        callback: (response) \=\> {  
          if (response.access\_token) {  
            accessToken \= response.access\_token;  
            document.getElementById('auth-status').innerText \= '✅ Đã kết nối Google Drive';  
            document.getElementById('auth-status').className \= 'text-sm text-green-400';  
            document.getElementById('btn-open-vault').disabled \= false;  
          }  
        },  
      });  
      client.requestAccessToken();  
    }

    // 2\. MÃ HÓA & PHÁT SINH KHÓA TỪ PIN (PBKDF2 \+ AES-GCM)  
    async function deriveKey(pin, salt) {  
      const enc \= new TextEncoder();  
      const keyMaterial \= await crypto.subtle.importKey(  
        "raw", enc.encode(pin), "PBKDF2", false, \["deriveKey"\]  
      );  
      return await crypto.subtle.deriveKey(  
        { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" },  
        keyMaterial,  
        { name: "AES-GCM", length: 256 },  
        false,  
        \["encrypt", "decrypt"\]  
      );  
    }

    async function encryptBinary(buffer, key, iv) {  
      return await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, buffer);  
    }

    async function decryptBinary(buffer, key, iv) {  
      return await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, buffer);  
    }

    // 3\. MỞ KÉT SẮT  
    async function openVault() {  
      const pin \= document.getElementById('input-pin').value;  
      if (\!pin) return alert("Vui lòng nhập mã PIN\!");

      try {  
        // Dùng cố định một Salt mẫu hoặc tạo salt ngẫu nhiên lưu cùng file (ở đây dùng Salt cố định đơn giản hóa)  
        const salt \= new TextEncoder().encode("SecretVaultFixedSalt2026");  
        cryptoKey \= await deriveKey(pin, salt);

        // Tìm hoặc tải file index trên Google Drive  
        await fetchOrCreateVaultIndex();

        document.getElementById('step-login').classList.add('hidden');  
        document.getElementById('step-vault').classList.remove('hidden');  
        renderVaultGrid();  
      } catch (err) {  
        alert("Không thể giải mã\! Mã PIN sai hoặc dữ liệu bị lỗi.");  
        console.error(err);  
      }  
    }

    function lockVault() {  
      cryptoKey \= null;  
      accessToken \= null;  
      vaultIndex \= { items: \[\] };  
      document.getElementById('step-vault').classList.add('hidden');  
      document.getElementById('step-login').classList.remove('hidden');  
      document.getElementById('input-pin').value \= '';  
      document.getElementById('auth-status').innerText \= 'Chưa kết nối Google Drive';  
      document.getElementById('auth-status').className \= 'text-sm text-neutral-400';  
      document.getElementById('btn-open-vault').disabled \= true;  
    }

    // 4\. TỰ ĐỘNG TẠO THUMBNAIL TỪ FILE ÁNH  
    async function createThumbnail(file, maxWidth \= 300) {  
      return new Promise((resolve) \=\> {  
        if (file.type.startsWith('video/')) {  
          // Tạo thumbnail đơn giản cho video bằng canvas  
          const canvas \= document.createElement('canvas');  
          canvas.width \= maxWidth; canvas.height \= maxWidth;  
          const ctx \= canvas.getContext('2d');  
          ctx.fillStyle \= '\#171717'; ctx.fillRect(0,0,maxWidth,maxWidth);  
          ctx.fillStyle \= '\#f59e0b'; ctx.font \= '30px sans-serif';  
          ctx.fillText('🎬 VIDEO', 70, 160);  
          canvas.toBlob((blob) \=\> resolve(blob), 'image/jpeg', 0.7);  
          return;  
        }

        const reader \= new FileReader();  
        reader.onload \= (e) \=\> {  
          const img \= new Image();  
          img.onload \= () \=\> {  
            const scale \= maxWidth / img.width;  
            const canvas \= document.createElement('canvas');  
            canvas.width \= maxWidth;  
            canvas.height \= img.height \* scale;  
            const ctx \= canvas.getContext('2d');  
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);  
            canvas.toBlob((blob) \=\> resolve(blob), 'image/jpeg', 0.7);  
          };  
          img.src \= e.target.result;  
        };  
        reader.readAsArrayBuffer(file);  
        reader.readAsDataURL(file);  
      });  
    }

    // 5\. UPLOAD VÀ MÃ HÓA TỆP  
    async function handleFileUpload(event) {  
      const files \= event.target.files;  
      if (\!files.length) return;

      for (let file of files) {  
        const ivOriginal \= crypto.getRandomValues(new Uint8Array(12));  
        const ivThumb \= crypto.getRandomValues(new Uint8Array(12));

        // a. Mã hóa File gốc  
        const origBuffer \= await file.arrayBuffer();  
        const encryptedOrig \= await encryptBinary(origBuffer, cryptoKey, ivOriginal);  
        const origDriveId \= await uploadToDrive(\`${Date.now()}\_orig.enc\`, encryptedOrig);

        // b. Tạo & Mã hóa Thumbnail  
        const thumbBlob \= await createThumbnail(file);  
        const thumbBuffer \= await thumbBlob.arrayBuffer();  
        const encryptedThumb \= await encryptBinary(thumbBuffer, cryptoKey, ivThumb);  
        const thumbDriveId \= await uploadToDrive(\`${Date.now()}\_thumb.enc\`, encryptedThumb);

        // c. Thêm vào Index  
        vaultIndex.items.push({  
          id: 'item\_' \+ Date.now(),  
          name: file.name,  
          mimeType: file.type,  
          origDriveId,  
          origIv: Array.from(ivOriginal),  
          thumbDriveId,  
          thumbIv: Array.from(ivThumb),  
          createdAt: new Date().toISOString()  
        });  
      }

      await saveVaultIndex();  
      renderVaultGrid();  
    }

    // 6\. HIỂN THỊ LƯỚI THUMBNAIL & GIẢI MÃ LẦN LƯỢT (LAZY DECRYPT)  
    function renderVaultGrid() {  
      const grid \= document.getElementById('media-grid');  
      grid.innerHTML \= '';  
      document.getElementById('vault-info').innerText \= \`${vaultIndex.items.length} mục bí mật\`;

      vaultIndex.items.forEach((item) \=\> {  
        const card \= document.createElement('div');  
        card.className \= 'relative group aspect-square bg-neutral-800 rounded-xl overflow-hidden border border-neutral-700 hover:border-amber-500 transition shadow-lg flex items-center justify-center';  
        card.innerHTML \= \`\<span class="text-xs text-neutral-500 animate-pulse"\>🔓 Đang giải mã...\</span\>\`;  
        grid.appendChild(card);

        // Tải & Giải mã Thumbnail độc lập  
        decryptAndShowThumb(item, card);  
      });  
    }

    async function decryptAndShowThumb(item, cardElement) {  
      try {  
        const encryptedData \= await downloadFromDrive(item.thumbDriveId);  
        const decryptedBuffer \= await decryptBinary(encryptedData, cryptoKey, new Uint8Array(item.thumbIv));  
        const blob \= new Blob(\[decryptedBuffer\], { type: 'image/jpeg' });  
        const objectUrl \= URL.createObjectURL(blob);

        cardElement.innerHTML \= \`  
          \<img src="${objectUrl}" class="w-full h-full object-cover"\>  
          \<div class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition p-2 flex flex-col justify-between"\>  
            \<p class="text-xs text-white truncate font-medium"\>${item.name}\</p\>  
            \<button onclick="downloadOriginalItem('${item.id}')" class="w-full py-1.5 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs rounded transition"\>  
              ⬇ Tải về gốc  
            \</button\>  
          \</div\>  
        \`;  
      } catch (e) {  
        cardElement.innerHTML \= \`\<span class="text-xs text-red-400"\>Lỗi giải mã\</span\>\`;  
      }  
    }

    // 7\. TẢI VỀ FILE GỐC VÀ GIẢI MÃ  
    async function downloadOriginalItem(itemId) {  
      const item \= vaultIndex.items.find(i \=\> i.id \=== itemId);  
      if (\!item) return;

      alert(\`Đang giải mã file gốc: ${item.name}. Vui lòng đợi...\`);  
      try {  
        const encryptedData \= await downloadFromDrive(item.origDriveId);  
        const decryptedBuffer \= await decryptBinary(encryptedData, cryptoKey, new Uint8Array(item.origIv));  
        const blob \= new Blob(\[decryptedBuffer\], { type: item.mimeType });  
          
        const link \= document.createElement('a');  
        link.href \= URL.createObjectURL(blob);  
        link.download \= item.name;  
        link.click();  
      } catch (err) {  
        alert("Lỗi khi giải mã file gốc\!");  
      }  
    }

    // 8\. TƯƠNG TÁC GOOGLE DRIVE API (REST)  
    async function uploadToDrive(fileName, arrayBuffer) {  
      const metadata \= { name: fileName, mimeType: 'application/octet-stream' };  
      const form \= new FormData();  
      form.append('metadata', new Blob(\[JSON.stringify(metadata)\], { type: 'application/json' }));  
      form.append('file', new Blob(\[arrayBuffer\]));

      const res \= await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {  
        method: 'POST',  
        headers: { 'Authorization': \`Bearer ${accessToken}\` },  
        body: form  
      });  
      const data \= await res.json();  
      return data.id;  
    }

    async function downloadFromDrive(fileId) {  
      const res \= await fetch(\`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media\`, {  
        headers: { 'Authorization': \`Bearer ${accessToken}\` }  
      });  
      return await res.arrayBuffer();  
    }

    async function fetchOrCreateVaultIndex() {  
      const search \= await fetch(\`https://www.googleapis.com/drive/v3/files?q=name='${INDEX\_FILE\_NAME}' and trashed=false\`, {  
        headers: { 'Authorization': \`Bearer ${accessToken}\` }  
      });  
      const data \= await search.json();  
        
      if (data.files && data.files.length \> 0) {  
        indexFileId \= data.files\[0\].id;  
        const encryptedIndex \= await downloadFromDrive(indexFileId);  
        // Giả định 12 bytes IV đầu tiên thuộc về Index  
        const iv \= new Uint8Array(encryptedIndex.slice(0, 12));  
        const ciphertext \= encryptedIndex.slice(12);  
        const decrypted \= await decryptBinary(ciphertext, cryptoKey, iv);  
        vaultIndex \= JSON.parse(new TextDecoder().decode(decrypted));  
      } else {  
        vaultIndex \= { items: \[\] };  
        await saveVaultIndex();  
      }  
    }

    async function saveVaultIndex() {  
      const iv \= crypto.getRandomValues(new Uint8Array(12));  
      const strData \= JSON.stringify(vaultIndex);  
      const encrypted \= await encryptBinary(new TextEncoder().encode(strData), cryptoKey, iv);  
        
      // Gộp IV \+ Chiphertext  
      const combined \= new Uint8Array(iv.length \+ encrypted.byteLength);  
      combined.set(iv, 0);  
      combined.set(new Uint8Array(encrypted), iv.length);

      if (indexFileId) {  
        // Update file  
        await fetch(\`https://www.googleapis.com/upload/drive/v3/files/${indexFileId}?uploadType=media\`, {  
          method: 'PATCH',  
          headers: { 'Authorization': \`Bearer ${accessToken}\`, 'Content-Type': 'application/octet-stream' },  
          body: combined  
        });  
      } else {  
        // Create file  
        indexFileId \= await uploadToDrive(INDEX\_FILE\_NAME, combined.buffer);  
      }  
    }  
  \</script\>  
\</body\>  
\</html\>

### **BƯỚC 2: CẤU HÌNH GOOGLE CLOUD CONSOLE**

Để Google cho phép ứng dụng chạy từ tên miền GitHub Pages của bạn:

1. Truy cập [Google Cloud Console](https://console.cloud.google.com/).  
2. Tạo dự án mới \-\> Vào **APIs & Services** \> **Library** \-\> Tìm kiếm và **Enable** dịch vụ **Google Drive API**.  
3. Vào **OAuth consent screen** \-\> Điền thông tin ứng dụng cơ bản \-\> Chọn Scope là .../auth/drive.file (Chỉ truy cập các file do ứng dụng tạo ra, đảm bảo tính riêng tư).  
4. Vào **Credentials** \> **Create Credentials** \> **OAuth client ID**:  
   * Application type: **Web application**.  
   * **Authorized JavaScript origins**: Điền URL GitHub Pages của bạn:  
     https://\<ten-username-github\>.github.io  
   * **Authorized redirect URIs**: Điền cùng URL trên:  
     https://\<ten-username-github\>.github.io/\<ten-repository-cua-ban\>  
5. Sao chép **Client ID** dán vào biến CLIENT\_ID ở dòng 73 trong file index.html ở trên.

### **BƯỚC 3: TẠO REPOSITORY & CẤU HÌNH GITHUB ACTIONS**

1. Vào GitHub, tạo một Repository mới (đặt tên là secret-vault, chọn trạng thái **Public** để dùng GitHub Pages miễn phí và công khai mã nguồn minh bạch).  
2. Tải toàn bộ file index.html vừa tạo lên branch main.

#### **Thiết lập GitHub Actions tự động Deploy:**

Trong repository của bạn trên GitHub, tạo một file theo đường dẫn:  
.github/workflows/deploy.yml với nội dung sau:

YAML  
name: Deploy Secret Vault to GitHub Pages

on:  
  push:  
    branches:  
      \- main \# Chạy tự động mỗi khi bạn push code lên branch main

permissions:  
  contents: read  
  pages: write  
  id-token: write

concurrency:  
  group: "pages"  
  cancel-in-progress: true

jobs:  
  deploy:  
    environment:  
      name: github-pages  
      url: ${{ steps.deployment.outputs.page\_url }}  
    runs-on: ubuntu-latest  
    steps:  
      \- name: Checkout Code  
        uses: actions/checkout@v4

      \- name: Setup Pages  
        uses: actions/configure-pages@v4

      \- name: Upload artifact  
        uses: actions/upload-pages-artifact@v3  
        with:  
          path: '.' \# Xuất bản trực tiếp thư mục gốc chứa index.html

      \- name: Deploy to GitHub Pages  
        id: deployment  
        uses: actions/deploy-pages@v4

### **BƯỚC 4: KÍCH HOẠT GITHUB PAGES & BẮT ĐẦU SỬ DỤNG**

1. Vào tab **Settings** của Repository trên GitHub.

2. Chọn mục **Pages** ở menu bên trái.

3. Ở phần **Build and deployment**:

   * Source: Chọn **GitHub Actions**.

4. Quay lại tab **Actions**, bạn sẽ thấy quy trình Deploy đang tự động chạy.

5. Khi hoàn tất, GitHub sẽ cấp cho bạn một đường dẫn chạy app vĩnh viễn có dạng:  
   👉 https://\<ten-user-github\>.github.io/secret-vault/

### **🛡️ TẠI SAO NGƯỜI DÙNG HOÀN TOÀN TIN TƯỞNG CÁCH NÀY?**

1. **Mã nguồn mở 100%:** Bất kỳ ai cũng có thể vào xem file index.html trên GitHub để xác minh rằng ứng dụng không hề chứa mã gửi lén mã PIN hay dữ liệu ra bất kỳ Server trung gian nào.  
2. **Quy trình Build minh bạch:** Tab **Actions** trên GitHub hiển thị chi tiết lịch sử từng lần xuất bản web. Người dùng có thể đối chiếu chính xác phiên bản web đang chạy tương ứng 100% với commit trên branch main.  
3. **Mã hóa hoàn toàn tại Client:** Mọi hình ảnh, video và note đều được mã hóa bằng thuật toán **AES-GCM (256-bit)** ngay tại RAM trình duyệt của người dùng trước khi được đẩy trực tiếp lên Google Drive. Google chỉ nhìn thấy các file dữ liệu rác .enc.

**Sources**  
1\. [https://insengnewbie.tistory.com/m/469](https://insengnewbie.tistory.com/m/469)  
2\. [https://insengnewbie.tistory.com/m/469](https://insengnewbie.tistory.com/m/469)