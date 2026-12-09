import express from 'express';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { parseToken, requireAuth, canAccessResource } from './authRoutes.js';

const router = express.Router();
const prisma = new PrismaClient();

// 获取所有动态活码（区分开发者模式与创作者模式，未登录仅见无主活码）
router.get('/', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    let whereClause = { userId: null };

    if (session?.role === 'developer') {
      whereClause = {};
    } else if (session?.userId) {
      whereClause = { OR: [{ userId: session.userId }, { userId: null }] };
    }

    const qrCodes = await prisma.qRCode.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        exam: {
          select: { id: true, title: true, status: true, totalScore: true }
        }
      }
    });
    res.json({ success: true, data: qrCodes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 根据试卷 ID 获取二维码（若无则即时自动生成并返回）
router.get('/by-exam/:examId', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    let qr = await prisma.qRCode.findFirst({
      where: { examId: req.params.examId },
      include: {
        exam: {
          select: { id: true, title: true, totalScore: true, passScore: true }
        }
      }
    });

    if (!qr) {
      const exam = await prisma.exam.findUnique({ where: { id: req.params.examId } });
      if (!exam) return res.status(404).json({ success: false, message: '试卷不存在' });

      const codeKey = 'qr_' + crypto.randomBytes(6).toString('hex');
      qr = await prisma.qRCode.create({
        data: {
          userId: exam.userId || (session ? session.userId : null),
          codeKey,
          title: exam.title + ' 专属答题码',
          examId: exam.id,
          isActive: true
        },
        include: {
          exam: {
            select: { id: true, title: true, totalScore: true, passScore: true }
          }
        }
      });
    }

    res.json({ success: true, data: qr });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 创建新活码
router.post('/', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    const { title, examId, customLogo, expireAt } = req.body;
    const codeKey = 'qr_' + crypto.randomBytes(6).toString('hex');

    const newQr = await prisma.qRCode.create({
      data: {
        userId: session ? session.userId : null,
        codeKey,
        title: title || '未命名活码',
        examId: examId || null,
        customLogo: customLogo || null,
        expireAt: expireAt ? new Date(expireAt) : null,
        isActive: true
      },
      include: {
        exam: {
          select: { id: true, title: true }
        }
      }
    });

    res.json({ success: true, data: newQr });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 更新活码（切换关联试卷、更改启用/禁用状态等）
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const existing = await prisma.qRCode.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: '活码不存在' });
    }
    if (!canAccessResource(req.session, existing.userId)) {
      return res.status(403).json({ success: false, message: '无权修改此活码' });
    }

    const { title, examId, isActive, customLogo, expireAt } = req.body;

    const updatedQr = await prisma.qRCode.update({
      where: { id: req.params.id },
      data: {
        title,
        examId: examId !== undefined ? examId : undefined,
        isActive: isActive !== undefined ? isActive : undefined,
        customLogo: customLogo !== undefined ? customLogo : undefined,
        expireAt: expireAt ? new Date(expireAt) : expireAt === null ? null : undefined
      },
      include: {
        exam: {
          select: { id: true, title: true }
        }
      }
    });

    res.json({ success: true, data: updatedQr });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 核心活码解析函数（供 /api/qr/redirect/:codeKey 与服务端首包 HTML 直出复用）
export async function resolveExamByCodeKey(codeKey) {
  const qr = await prisma.qRCode.findUnique({
    where: { codeKey },
    include: {
      exam: {
        include: {
          questions: {
            orderBy: { orderIndex: 'asc' }
          }
        }
      }
    }
  });

  let targetExam = qr?.exam;
  let qrTitle = qr?.title || '在线标准化考核';

  if (!qr) {
    const directExam = await prisma.exam.findUnique({
      where: { id: codeKey },
      include: { questions: { orderBy: { orderIndex: 'asc' } } }
    });

    if (!directExam) {
      return {
        httpStatus: 404,
        payload: { success: false, message: '该考试二维码不存在或已失效，请联系管理员获取最新二维码' }
      };
    }
    targetExam = directExam;
    qrTitle = directExam.title;
  } else {
    if (!qr.isActive) {
      return {
        httpStatus: 403,
        payload: { success: false, message: '该考试二维码已暂停使用' }
      };
    }

    if (qr.expireAt && new Date(qr.expireAt) < new Date()) {
      return {
        httpStatus: 403,
        payload: { success: false, message: '该二维码已过期失效' }
      };
    }

    if (!targetExam) {
      return {
        httpStatus: 404,
        payload: { success: false, message: '该二维码暂未关联有效试卷，请联系管理员配置' }
      };
    }
  }

  if (targetExam.status === 'closed') {
    return {
      httpStatus: 403,
      payload: { success: false, message: '该考试已关闭，暂不支持作答' }
    };
  }

  if (qr) {
    await prisma.qRCode.update({
      where: { id: qr.id },
      data: { scanCount: { increment: 1 } }
    });
  }

  const examRules = JSON.parse(targetExam.examRules || '{}');
  const safeQuestions = targetExam.questions.map(q => ({
    id: q.id,
    type: q.type,
    stem: q.stem,
    options: q.options ? JSON.parse(q.options) : null,
    score: q.score,
    orderIndex: q.orderIndex
  }));

  return {
    httpStatus: 200,
    payload: {
      success: true,
      data: {
        qrTitle,
        exam: {
          id: targetExam.id,
          title: targetExam.title,
          description: targetExam.description,
          durationMinutes: targetExam.durationMinutes,
          passScore: targetExam.passScore,
          totalScore: targetExam.totalScore,
          requiredFields: JSON.parse(targetExam.requiredFields || '["name"]'),
          examRules,
          questions: safeQuestions
        }
      }
    }
  };
}

// C 端扫码公开重定向接口（获取活码绑定的活跃试卷及题目）
router.get('/redirect/:codeKey', async (req, res) => {
  try {
    const { httpStatus, payload } = await resolveExamByCodeKey(req.params.codeKey);
    res.status(httpStatus).json(payload);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 删除活码
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const existing = await prisma.qRCode.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: '活码不存在' });
    }
    if (!canAccessResource(req.session, existing.userId)) {
      return res.status(403).json({ success: false, message: '无权删除此活码' });
    }

    await prisma.qRCode.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: '活码删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
