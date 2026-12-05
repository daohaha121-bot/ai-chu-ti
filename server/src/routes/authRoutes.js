import express from 'express';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';

const router = express.Router();
const prisma = new PrismaClient();

const DEV_PASSWORD = process.env.DEV_PASSWORD || 'admin888';
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto
  .createHash('sha256')
  .update(`${DEV_PASSWORD}_ai_exam_hmac_secret_v1`)
  .digest('hex');
const TOKEN_TTL_MS = 30 * 24 * 3600 * 1000; // 30 天有效期

// HMAC-SHA256 签名 Token，防止伪造角色或越权
function createToken(userId, role) {
  const payload = Buffer.from(JSON.stringify({ userId, role, time: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function parseToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  try {
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(payloadB64).digest('base64url');
    const actualBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (!parsed || !parsed.userId || !parsed.role) return null;
    if (parsed.time && Date.now() - parsed.time > TOKEN_TTL_MS) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

// 通用登录态校验中间件
export function requireAuth(req, res, next) {
  const session = parseToken(req.headers.authorization);
  if (!session || !session.userId) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: '请先登录管理员或创作者账号后再执行此操作'
    });
  }
  req.session = session;
  next();
}

// 开发者权限校验中间件
export function requireDeveloper(req, res, next) {
  const session = parseToken(req.headers.authorization);
  if (!session || !session.userId) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: '请先使用开发者口令登录'
    });
  }
  if (session.role !== 'developer') {
    return res.status(403).json({
      success: false,
      message: '仅超级开发者可执行此操作'
    });
  }
  req.session = session;
  next();
}

// 校验当前登录用户是否有权操作目标资源
export function canAccessResource(session, resourceUserId) {
  if (!session || !session.userId) return false;
  if (session.role === 'developer') return true;
  if (!resourceUserId) return true; // 历史无主资源允许已登录创作者管理
  return resourceUserId === session.userId;
}

// 开发者专属登录（输入专属口令进入超级管理员开发者模式）
router.post('/developer-login', async (req, res) => {
  try {
    const { password } = req.body;
    if (password !== DEV_PASSWORD) {
      return res.status(401).json({ success: false, message: '开发者口令错误' });
    }

    // 查找或初始化开发者账号
    let devUser = await prisma.user.findFirst({ where: { role: 'developer' } });
    if (!devUser) {
      devUser = await prisma.user.create({
        data: {
          nickname: '超级开发者 (平台主理人)',
          role: 'developer',
          isVip: true,
          freeQuota: 999999
        }
      });
    }

    const token = createToken(devUser.id, 'developer');
    res.json({
      success: true,
      message: '欢迎回到超级开发者模式！',
      data: {
        token,
        user: devUser
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 微信扫码一键登录（支持真实或高保真一键授权模拟）
router.post('/wechat-login', async (req, res) => {
  try {
    const { openid = 'wx_' + crypto.randomBytes(4).toString('hex'), nickname = '微信考卷创作者' } = req.body;

    let user = await prisma.user.findUnique({ where: { openid } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          openid,
          nickname,
          role: 'user',
          freeQuota: 3, // 赠送 3 次免费体验额度
          isVip: false
        }
      });
    }

    const token = createToken(user.id, user.role);
    res.json({
      success: true,
      data: {
        token,
        user
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 获取当前登录人信息
router.get('/me', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    if (!session || !session.userId) {
      return res.json({ success: true, data: null }); // 未登录
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        _count: { select: { exams: true, qrCodes: true, orders: true } }
      }
    });

    if (!user) {
      return res.json({ success: true, data: null });
    }

    // 检查 VIP 是否已过期
    let isVip = user.isVip;
    if (isVip && user.vipExpireAt && new Date(user.vipExpireAt) < new Date()) {
      isVip = false;
      await prisma.user.update({ where: { id: user.id }, data: { isVip: false } });
    }

    res.json({
      success: true,
      data: {
        ...user,
        isVip
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 开发者专属：获取全平台所有创作者用户列表
router.get('/users', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    if (!session || session.role !== 'developer') {
      return res.status(403).json({ success: false, message: '需要开发者权限' });
    }

    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { exams: true, qrCodes: true, orders: true } }
      }
    });

    res.json({ success: true, data: users });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
