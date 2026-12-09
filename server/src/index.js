import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

import examRoutes from './routes/examRoutes.js';
import qrRoutes, { resolveExamByCodeKey } from './routes/qrRoutes.js';
import submissionRoutes from './routes/submissionRoutes.js';
import configRoutes from './routes/configRoutes.js';
import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import importRoutes from './routes/importRoutes.js';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 注意：不再将 uploads 临时解析目录静态暴露到公网，防止上传的参考文档泄漏

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/import', importRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/config', configRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// C 端扫码首包直出预加载：一次 HTTP 往返同时交付 HTML 骨架与整套考题数据，彻底消除微信二次跨境请求等待
app.get('/exam/:codeKey', async (req, res) => {
  const distIndex = path.resolve(process.cwd(), '../client/dist/index.html');
  if (!fs.existsSync(distIndex)) {
    return res.status(404).send('Frontend build not found');
  }

  try {
    let html = fs.readFileSync(distIndex, 'utf-8');
    const codeKey = req.params.codeKey;
    const { payload } = await resolveExamByCodeKey(codeKey);
    const examTitle = payload?.data?.exam?.title || '在线考试答题';
    const safeTitle = escapeHtml(examTitle);
    const safeJson = JSON.stringify({ codeKey, ...payload }).replace(/</g, '\\u003c');

    html = html.replace(/<title>.*?<\/title>/, `<title>${safeTitle}</title>`);
    html = html.replace(
      '</head>',
      `<script>window.__PRELOADED_EXAM__=${safeJson};</script></head>`
    );
    html = html.replace(
      '<div id="app"></div>',
      `<div id="app"><div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#f8fafc;color:#0f172a;"><div style="font-size:28px;margin-bottom:10px;">📝</div><div style="font-size:16px;font-weight:800;max-width:320px;line-height:1.4;margin-bottom:8px;">${safeTitle}</div><div style="font-size:12px;color:#64748b;">考卷数据已就绪，正在展开试题...</div></div></div>`
    );

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.send(html);
  } catch (err) {
    console.error('SSR preload error:', err);
    res.sendFile(distIndex);
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`=================================================`);
  console.log(`🚀 AI 智能考试系统后端服务运行在: http://localhost:${PORT}`);
  console.log(`🌐 局域网访问地址: http://0.0.0.0:${PORT}`);
  console.log(`=================================================`);
});
