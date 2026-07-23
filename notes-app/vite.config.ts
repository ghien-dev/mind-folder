import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // GitHub Pages phục vụ ở /grab360/ — CI đặt BASE_PATH, local dev vẫn là /
  base: process.env.BASE_PATH ?? '/',
  server: {
    // Cổng cố định vì origin này được đăng ký trong Google Cloud Console.
    // strictPort: thà báo lỗi còn hơn tự nhảy sang cổng khác — cổng lạ thì OAuth
    // sẽ bị Google từ chối với lỗi redirect_uri_mismatch khó đoán ra nguyên nhân.
    port: 9999,
    strictPort: true,
    // Mặc định Vite chỉ bind localhost — true = bind 0.0.0.0, để truy cập được qua IP LAN.
    host: true,
    // Quick Tunnel của Cloudflare đổi subdomain mỗi lần chạy — cho phép cả dải *.trycloudflare.com
    // nip.io: DNS wildcard trỏ <ip>.nip.io về chính IP đó — dùng để test OAuth qua LAN vì
    // Google không cho thêm origin dạng IP trần vào Authorized JavaScript origins.
    allowedHosts: ['.trycloudflare.com', '.nip.io', 'mindexploer.fnb.pro.vn'],
  },
  preview: {
    port: 9999,
    strictPort: true,
    host: true,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-maskable.svg'],
      manifest: {
        name: 'PolyNote',
        short_name: 'PolyNote',
        description:
          'Ghi chú đa định dạng: markdown, kanban, mind map, flowchart — lưu trữ local, không cần backend.',
        theme_color: '#f5f5f7',
        background_color: '#f5f5f7',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // mermaid tạo bundle lớn, nâng giới hạn precache
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
      },
    }),
  ],
})
