import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { generateExamWithAI, parseFileContent } from '../services/aiService.js';
import { parseToken, requireAuth, canAccessResource } from './authRoutes.js';

const router = express.Router();
const prisma = new PrismaClient();

const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const upload = multer({ dest: uploadDir });

// AI 出题生成接口（校验额度与 VIP 权限）
router.post('/generate', upload.single('referenceFile'), async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    let currentUser = null;

    if (session && session.userId) {
      currentUser = await prisma.user.findUnique({ where: { id: session.userId } });
      if (currentUser && currentUser.role !== 'developer' && !currentUser.isVip) {
        if (currentUser.freeQuota <= 0) {
          return res.status(403).json({
            success: false,
            code: 'QUOTA_EXPIRED',
            message: '您的免费出题额度已用完，请升级开通 VIP 畅享无限出题！'
          });
        }
      }
    }

    const {
      title,
      topic,
      questionTypes,
      totalQuestions,
      difficulty,
      totalScore,
      requiredFields,
      examRules
    } = req.body;

    let parsedTypes = ['single_choice', 'multi_choice', 'true_false', 'fill_blank', 'short_answer'];
    if (questionTypes) {
      parsedTypes = typeof questionTypes === 'string' ? JSON.parse(questionTypes) : questionTypes;
    }

    let referenceText = '';
    if (req.file) {
      referenceText = await parseFileContent(req.file);
    }

    const aiResult = await generateExamWithAI({
      title: title || topic || 'AI 智能试卷',
      topic: topic || '综合测试',
      questionTypes: parsedTypes,
      totalQuestions: parseInt(totalQuestions) || 10,
      difficulty: difficulty || 'medium',
      totalScore: parseFloat(totalScore) || 100,
      referenceText
    });

    const newExam = await prisma.exam.create({
      data: {
        userId: currentUser ? currentUser.id : null,
        title: aiResult.title || title || 'AI 智能试卷',
        description: aiResult.description || '基于 AI 自动生成的综合试卷',
        passScore: parseFloat(aiResult.passScore) || 60,
        totalScore: parseFloat(aiResult.totalScore) || 100,
        requiredFields: typeof requiredFields === 'string' ? requiredFields : JSON.stringify(requiredFields || ['name']),
        examRules: typeof examRules === 'string' ? examRules : JSON.stringify(examRules || {
          maxSubmissions: 1,
          showAnswers: true,
          preventCheating: true,
          idleTimeoutSeconds: 60
        }),
        questions: {
          create: (aiResult.questions || []).map((q, idx) => ({
            type: q.type || 'single_choice',
            stem: q.stem || '题干缺失',
            options: q.options ? JSON.stringify(q.options) : null,
            answer: typeof q.answer === 'object' ? JSON.stringify(q.answer) : String(q.answer || ''),
            score: parseFloat(q.score) || 10,
            analysis: q.analysis || '',
            orderIndex: idx
          }))
        }
      },
      include: {
        questions: true
      }
    });

    // 扣减非 VIP 用户的免费出题额度
    if (currentUser && currentUser.role !== 'developer' && !currentUser.isVip) {
      await prisma.user.update({
        where: { id: currentUser.id },
        data: { freeQuota: { decrement: 1 } }
      });
    }

    // 自动为新生成的试卷创建专属动态活码
    const codeKey = 'qr_' + crypto.randomBytes(6).toString('hex');
    const qrCode = await prisma.qRCode.create({
      data: {
        userId: currentUser ? currentUser.id : null,
        codeKey,
        title: newExam.title + ' 专属答题码',
        examId: newExam.id,
        isActive: true
      }
    });

    res.json({ success: true, data: newExam, qrCode });
  } catch (error) {
    console.error('AI 出题失败:', error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    // 清理上传的临时参考文件，避免磁盘堆积
    if (req.file && fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) {}
    }
  }
});

// 获取试卷列表（开发者看全站，普通创作者看自己与公共卷，未登录仅看公共无主卷）
router.get('/', async (req, res) => {
  try {
    const session = parseToken(req.headers.authorization);
    let whereClause = { userId: null };

    if (session?.role === 'developer') {
      whereClause = {};
    } else if (session?.userId) {
      whereClause = { OR: [{ userId: session.userId }, { userId: null }] };
    }

    const exams = await prisma.exam.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { nickname: true, role: true } },
        qrCodes: { select: { id: true, codeKey: true, scanCount: true, isActive: true } },
        _count: {
          select: { questions: true, submissions: true, qrCodes: true }
        }
      }
    });
    res.json({ success: true, data: exams });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 获取试卷详情及题目（含标准答案，需登录权限，防止考生越权查看答案）
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const exam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      include: {
        questions: {
          orderBy: { orderIndex: 'asc' }
        },
        qrCodes: {
          select: { id: true, codeKey: true, title: true, isActive: true, scanCount: true }
        }
      }
    });
    if (!exam) return res.status(404).json({ success: false, message: '试卷不存在' });
    if (!canAccessResource(req.session, exam.userId)) {
      return res.status(403).json({ success: false, message: '无权查看此试卷详情' });
    }

    res.json({ success: true, data: exam });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 更新/二次编辑试卷（支持部分字段更新、保存考试限时、且保留原题目 ID 不破坏历史错题统计）
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const existingExam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      include: { questions: { select: { id: true } } }
    });
    if (!existingExam) {
      return res.status(404).json({ success: false, message: '试卷不存在' });
    }
    if (!canAccessResource(req.session, existingExam.userId)) {
      return res.status(403).json({ success: false, message: '无权修改此试卷' });
    }

    const {
      title,
      description,
      durationMinutes,
      passScore,
      totalScore,
      requiredFields,
      examRules,
      status,
      questions
    } = req.body;

    const updateData = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (durationMinutes !== undefined && !isNaN(parseInt(durationMinutes))) {
      updateData.durationMinutes = parseInt(durationMinutes);
    }
    if (passScore !== undefined && !isNaN(parseFloat(passScore))) {
      updateData.passScore = parseFloat(passScore);
    }
    if (totalScore !== undefined && !isNaN(parseFloat(totalScore))) {
      updateData.totalScore = parseFloat(totalScore);
    }
    if (requiredFields !== undefined) {
      updateData.requiredFields = typeof requiredFields === 'string'
        ? requiredFields
        : JSON.stringify(requiredFields);
    }
    if (examRules !== undefined) {
      updateData.examRules = typeof examRules === 'string'
        ? examRules
        : JSON.stringify(examRules);
    }
    if (status !== undefined) updateData.status = status;

    const updatedExam = await prisma.$transaction(async (tx) => {
      if (Array.isArray(questions)) {
        const existingIdSet = new Set(existingExam.questions.map(q => q.id));
        const keptIds = [];

        for (let idx = 0; idx < questions.length; idx++) {
          const q = questions[idx];
          const questionPayload = {
            type: q.type || 'single_choice',
            stem: q.stem || '',
            options: Array.isArray(q.options) ? JSON.stringify(q.options) : (q.options || null),
            answer: typeof q.answer === 'object' && q.answer !== null
              ? JSON.stringify(q.answer)
              : String(q.answer ?? ''),
            score: !isNaN(parseFloat(q.score)) ? parseFloat(q.score) : 5,
            analysis: q.analysis || '',
            orderIndex: idx
          };

          if (q.id && existingIdSet.has(q.id)) {
            keptIds.push(q.id);
            await tx.question.update({
              where: { id: q.id },
              data: questionPayload
            });
          } else {
            const createdQ = await tx.question.create({
              data: {
                examId: req.params.id,
                ...questionPayload
              }
            });
            keptIds.push(createdQ.id);
          }
        }

        // 仅删除已被用户移除的题目，保留未删题目的 UUID 以保证历史交卷错题统计完整
        await tx.question.deleteMany({
          where: {
            examId: req.params.id,
            id: { notIn: keptIds }
          }
        });
      }

      return await tx.exam.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
          questions: {
            orderBy: { orderIndex: 'asc' }
          }
        }
      });
    });

    res.json({ success: true, data: updatedExam });
  } catch (error) {
    console.error('更新试卷失败:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// 一键复制试卷（克隆试卷配置与所有题目，生成独立二维码，参考数据归零）
router.post('/:id/duplicate', requireAuth, async (req, res) => {
  try {
    const originExam = await prisma.exam.findUnique({
      where: { id: req.params.id },
      include: {
        questions: {
          orderBy: { orderIndex: 'asc' }
        }
      }
    });

    if (!originExam) {
      return res.status(404).json({ success: false, message: '要复制的试卷不存在' });
    }
    if (!canAccessResource(req.session, originExam.userId)) {
      return res.status(403).json({ success: false, message: '无权复制此试卷' });
    }

    const newTitle = `${originExam.title} (副本)`;

    // 数据库事务复制试卷和题目
    const duplicatedExam = await prisma.$transaction(async (tx) => {
      const created = await tx.exam.create({
        data: {
          userId: originExam.userId,
          title: newTitle,
          description: originExam.description,
          durationMinutes: originExam.durationMinutes,
          passScore: originExam.passScore,
          totalScore: originExam.totalScore,
          requiredFields: originExam.requiredFields,
          examRules: originExam.examRules,
          status: 'active',
          questions: {
            create: (originExam.questions || []).map((q, idx) => ({
              type: q.type,
              stem: q.stem,
              options: q.options,
              answer: q.answer,
              score: q.score,
              analysis: q.analysis,
              orderIndex: idx
            }))
          }
        },
        include: {
          questions: true
        }
      });

      // 自动为新试卷创建独立的动态活码
      const codeKey = 'qr_' + crypto.randomBytes(6).toString('hex');
      const qrCode = await tx.qRCode.create({
        data: {
          userId: created.userId,
          codeKey,
          title: created.title + ' 专属答题码',
          examId: created.id,
          isActive: true
        }
      });

      return { ...created, qrCodes: [qrCode] };
    });

    res.json({ success: true, message: '试卷复制成功！', data: duplicatedExam });
  } catch (error) {
    console.error('复制试卷失败:', error);
    res.status(500).json({ success: false, message: '复制试卷失败: ' + error.message });
  }
});

// 删除试卷
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const existingExam = await prisma.exam.findUnique({ where: { id: req.params.id } });
    if (!existingExam) {
      return res.status(404).json({ success: false, message: '试卷不存在' });
    }
    if (!canAccessResource(req.session, existingExam.userId)) {
      return res.status(403).json({ success: false, message: '无权删除此试卷' });
    }

    await prisma.exam.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: '试卷删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
