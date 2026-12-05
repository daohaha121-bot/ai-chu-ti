import express from 'express';
import { PrismaClient } from '@prisma/client';
import * as XLSX from 'xlsx';
import { requireAuth, canAccessResource } from './authRoutes.js';

const router = express.Router();
const prisma = new PrismaClient();

// 提取选项前缀字母（兼容 "A"、"A. 内容"、"A、内容"、"A 内容"）
function extractChoiceLetter(val) {
  const s = String(val || '').trim();
  const match = s.match(/^([A-Za-z])(?:\s*[.、:：)\）\s]|$)/);
  return match ? match[1].toUpperCase() : null;
}

// 去除选项前缀字母后的纯文本
function stripChoicePrefix(val) {
  return String(val || '')
    .trim()
    .replace(/^[A-Za-z]\s*[.、:：)\）\s]+/, '')
    .trim()
    .toLowerCase();
}

// 判断题答案归一化
function normalizeTrueFalse(val) {
  const s = String(val || '').trim().toLowerCase();
  if (['正确', '对', 'true', 't', 'yes', 'y', '√', '1'].includes(s)) return 'true';
  if (['错误', '错', 'false', 'f', 'no', 'n', '×', '✕', '0'].includes(s)) return 'false';
  return s;
}

// 解析多选题标准答案或用户答案（支持数组、JSON数组、"A,B,C"、"A、B、C"、"ABCDE"）
function parseMultiAnswerList(raw) {
  if (Array.isArray(raw)) {
    return raw.map(s => String(s || '').trim()).filter(Boolean);
  }
  const str = String(raw || '').trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) {
        return arr.map(s => String(s || '').trim()).filter(Boolean);
      }
    } catch (e) {}
  }
  const parts = str.split(/[,，、;；]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 1 && /^[A-Za-z]{2,10}$/.test(parts[0])) {
    return parts[0].toUpperCase().split('');
  }
  return parts;
}

// 自动判卷核心算法
export function evaluateAnswers(questions, userAnswers = {}) {
  let userScore = 0;
  let totalScore = 0;
  const questionResults = [];

  questions.forEach(q => {
    totalScore += q.score;
    const rawAnswer = userAnswers ? userAnswers[q.id] : undefined;
    let isCorrect = false;

    // 严密判定考生是否真正作答（非 undefined/null，且去除首尾空格后有实际内容）
    const hasAnswered = rawAnswer !== undefined && rawAnswer !== null && (
      Array.isArray(rawAnswer)
        ? rawAnswer.filter(item => String(item || '').trim().length > 0).length > 0
        : String(rawAnswer).trim().length > 0
    );

    const displayUserAnswer = hasAnswered ? rawAnswer : null;

    if (hasAnswered) {
      if (q.type === 'true_false') {
        const cleanUser = normalizeTrueFalse(rawAnswer);
        const cleanTarget = normalizeTrueFalse(q.answer);
        isCorrect = cleanUser.length > 0 && cleanUser === cleanTarget;
      } else if (q.type === 'single_choice') {
        const cleanUser = String(rawAnswer).trim().toLowerCase();
        const cleanTarget = String(q.answer || '').trim().toLowerCase();
        const uLetter = extractChoiceLetter(rawAnswer);
        const tLetter = extractChoiceLetter(q.answer);
        const uStripped = stripChoicePrefix(rawAnswer);
        const tStripped = stripChoicePrefix(q.answer);

        if (cleanUser === cleanTarget) {
          isCorrect = true;
        } else if (uLetter && tLetter && uLetter === tLetter) {
          isCorrect = true;
        } else if (uStripped.length > 0 && tStripped.length > 0 && uStripped === tStripped) {
          isCorrect = true;
        }
      } else if (q.type === 'multi_choice') {
        const uList = parseMultiAnswerList(rawAnswer);
        const tList = parseMultiAnswerList(q.answer);

        if (uList.length > 0 && tList.length > 0) {
          // 1. 完整文本精确集合比对
          const uNorm = [...new Set(uList.map(s => s.toLowerCase()))].sort().join('|');
          const tNorm = [...new Set(tList.map(s => s.toLowerCase()))].sort().join('|');

          // 2. 选项字母集合比对（兼容 "ABCDE" / "A,B,C" vs ["A. xx", "B. yy"]）
          const uLetters = uList.map(extractChoiceLetter);
          const tLetters = tList.map(extractChoiceLetter);
          const lettersComparable = uLetters.every(Boolean) && tLetters.every(Boolean);
          const uLetterKey = lettersComparable ? [...new Set(uLetters)].sort().join(',') : '';
          const tLetterKey = lettersComparable ? [...new Set(tLetters)].sort().join(',') : '';

          // 3. 去除前缀后的纯选项内容集合比对
          const uStrippedKey = [...new Set(uList.map(stripChoicePrefix).filter(Boolean))].sort().join('|');
          const tStrippedKey = [...new Set(tList.map(stripChoicePrefix).filter(Boolean))].sort().join('|');

          isCorrect =
            uNorm === tNorm ||
            (lettersComparable && uLetterKey === tLetterKey) ||
            (uStrippedKey.length > 0 && uStrippedKey === tStrippedKey);
        }
      } else if (q.type === 'fill_blank') {
        const cleanUser = String(rawAnswer).trim().toLowerCase().replace(/\s+/g, '');
        // 支持标准答案用 "|" 或 "/" 配置多个等价答案，禁止任意子串误判满分
        const acceptableTargets = String(q.answer || '')
          .split(/[|｜/]/)
          .map(s => s.trim().toLowerCase().replace(/\s+/g, ''))
          .filter(Boolean);
        isCorrect = cleanUser.length > 0 && acceptableTargets.includes(cleanUser);
      } else if (q.type === 'short_answer') {
        // 简答题需大于 5 个字且有实质内容
        isCorrect = String(rawAnswer).trim().length > 5;
      }
    } else {
      // 未作答一律判定为回答错误，不得分
      isCorrect = false;
    }

    const earned = isCorrect ? q.score : 0;
    userScore += earned;

    questionResults.push({
      questionId: q.id,
      stem: q.stem,
      type: q.type,
      userAnswer: displayUserAnswer,
      hasAnswered,
      standardAnswer: q.answer,
      isCorrect,
      score: earned,
      totalScore: q.score,
      analysis: q.analysis
    });
  });

  return { userScore, totalScore, questionResults };
}

// C 端考生交卷接口
router.post('/', async (req, res) => {
  try {
    const { examId, userInfo, answers, switchCount = 0 } = req.body;

    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: { questions: { orderBy: { orderIndex: 'asc' } } }
    });

    if (!exam) {
      return res.status(404).json({ success: false, message: '考试试卷不存在' });
    }

    if (exam.status === 'closed') {
      return res.status(403).json({ success: false, message: '该考试已关闭，停止接收答卷' });
    }

    const parsedUserInfo = typeof userInfo === 'string' ? JSON.parse(userInfo) : (userInfo || {});
    const parsedAnswers = typeof answers === 'string' ? JSON.parse(answers) : (answers || {});

    // 精准检查限制答题次数（按学号/工号或姓名精确比对，避免模糊 contains 误杀）
    const examRules = JSON.parse(exam.examRules || '{}');
    if (examRules.maxSubmissions && examRules.maxSubmissions > 0) {
      const targetStudentId = String(parsedUserInfo.student_id || '').trim();
      const targetName = String(parsedUserInfo.name || '').trim();

      if (targetStudentId || targetName) {
        const existingSubmissions = await prisma.submission.findMany({
          where: { examId },
          select: { userInfo: true }
        });

        const existingCount = existingSubmissions.filter(sub => {
          try {
            const info = JSON.parse(sub.userInfo || '{}');
            const subId = String(info.student_id || '').trim();
            const subName = String(info.name || '').trim();
            if (targetStudentId) {
              return subId === targetStudentId;
            }
            return subName === targetName;
          } catch (e) {
            return false;
          }
        }).length;

        if (existingCount >= examRules.maxSubmissions) {
          return res.status(403).json({ success: false, message: `您已达到最大允许答题次数 (${examRules.maxSubmissions} 次)` });
        }
      }
    }

    const { userScore, totalScore, questionResults } = evaluateAnswers(exam.questions, parsedAnswers);
    const isPassed = userScore >= exam.passScore;

    const submission = await prisma.submission.create({
      data: {
        examId,
        userInfo: JSON.stringify(parsedUserInfo),
        answers: JSON.stringify(parsedAnswers),
        score: userScore,
        totalScore,
        isPassed,
        switchCount: parseInt(switchCount) || 0
      }
    });

    res.json({
      success: true,
      data: {
        submissionId: submission.id,
        score: userScore,
        totalScore,
        isPassed,
        showAnswers: examRules.showAnswers !== false,
        details: examRules.showAnswers !== false ? questionResults : null
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// C 端考生通过交卷记录 ID 查询本人成绩单（解决长试卷 URL 超长及刷新空白问题）
router.get('/result/:id', async (req, res) => {
  try {
    const submission = await prisma.submission.findUnique({
      where: { id: req.params.id },
      include: {
        exam: {
          include: {
            questions: { orderBy: { orderIndex: 'asc' } }
          }
        }
      }
    });

    if (!submission || !submission.exam) {
      return res.status(404).json({ success: false, message: '未找到该交卷成绩记录' });
    }

    const examRules = JSON.parse(submission.exam.examRules || '{}');
    const showAnswers = examRules.showAnswers !== false;
    const parsedAnswers = JSON.parse(submission.answers || '{}');
    const { questionResults } = evaluateAnswers(submission.exam.questions, parsedAnswers);

    res.json({
      success: true,
      data: {
        submissionId: submission.id,
        score: submission.score,
        totalScore: submission.totalScore,
        isPassed: submission.isPassed,
        showAnswers,
        details: showAnswers ? questionResults : null
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 后台获取指定试卷的全量提交记录
router.get('/exam/:examId', requireAuth, async (req, res) => {
  try {
    const exam = await prisma.exam.findUnique({ where: { id: req.params.examId } });
    if (!exam) return res.status(404).json({ success: false, message: '试卷不存在' });
    if (!canAccessResource(req.session, exam.userId)) {
      return res.status(403).json({ success: false, message: '无权查看此试卷成绩记录' });
    }

    const submissions = await prisma.submission.findMany({
      where: { examId: req.params.examId },
      orderBy: { submittedAt: 'desc' }
    });

    const parsedSubmissions = submissions.map(s => ({
      ...s,
      userInfo: JSON.parse(s.userInfo || '{}'),
      answers: JSON.parse(s.answers || '{}')
    }));

    res.json({ success: true, data: parsedSubmissions });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 后台数据统计看板接口（平均分、最高分、错题率图表数据）
router.get('/analytics/:examId', requireAuth, async (req, res) => {
  try {
    const exam = await prisma.exam.findUnique({
      where: { id: req.params.examId },
      include: { questions: { orderBy: { orderIndex: 'asc' } } }
    });

    if (!exam) return res.status(404).json({ success: false, message: '试卷不存在' });
    if (!canAccessResource(req.session, exam.userId)) {
      return res.status(403).json({ success: false, message: '无权查看此试卷统计数据' });
    }

    const submissions = await prisma.submission.findMany({
      where: { examId: req.params.examId }
    });

    const totalCount = submissions.length;
    if (totalCount === 0) {
      return res.json({
        success: true,
        data: {
          totalSubmissions: 0,
          avgScore: 0,
          maxScore: 0,
          minScore: 0,
          passRate: 0,
          questionAnalytics: exam.questions.map(q => ({
            id: q.id,
            stem: q.stem,
            type: q.type,
            correctCount: 0,
            errorCount: 0,
            errorRate: 0,
            correctRate: 0
          }))
        }
      });
    }

    const scores = submissions.map(s => s.score);
    const avgScore = Number((scores.reduce((a, b) => a + b, 0) / totalCount).toFixed(1));
    const maxScore = Math.max(...scores);
    const minScore = Math.min(...scores);
    const passedCount = submissions.filter(s => s.isPassed).length;
    const passRate = Number(((passedCount / totalCount) * 100).toFixed(1));

    // 计算每道题的错题率与正确率
    const questionStats = exam.questions.map(q => {
      let correctCount = 0;
      submissions.forEach(sub => {
        const userAns = JSON.parse(sub.answers || '{}')[q.id];
        const evalRes = evaluateAnswers([q], { [q.id]: userAns });
        if (evalRes.userScore > 0) correctCount++;
      });

      const correctRate = Number(((correctCount / totalCount) * 100).toFixed(1));
      const errorRate = Number((100 - correctRate).toFixed(1));

      return {
        id: q.id,
        stem: q.stem,
        type: q.type,
        correctCount,
        errorCount: totalCount - correctCount,
        correctRate,
        errorRate
      };
    });

    res.json({
      success: true,
      data: {
        totalSubmissions: totalCount,
        avgScore,
        maxScore,
        minScore,
        passRate,
        questionAnalytics: questionStats
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Excel 成绩单一键导出
router.get('/export/excel/:examId', requireAuth, async (req, res) => {
  try {
    const exam = await prisma.exam.findUnique({ where: { id: req.params.examId } });
    if (!exam) return res.status(404).json({ success: false, message: '试卷不存在' });
    if (!canAccessResource(req.session, exam.userId)) {
      return res.status(403).json({ success: false, message: '无权导出此试卷成绩单' });
    }

    const submissions = await prisma.submission.findMany({
      where: { examId: req.params.examId },
      orderBy: { submittedAt: 'desc' }
    });

    const rows = submissions.map((sub, index) => {
      const uInfo = JSON.parse(sub.userInfo || '{}');
      return {
        '序号': index + 1,
        '姓名': uInfo.name || '匿名',
        '学号/工号': uInfo.student_id || '-',
        '部门/班级': uInfo.department || '-',
        '手机号码': uInfo.phone || '-',
        '得分': sub.score,
        '试卷总分': sub.totalScore,
        '是否合格': sub.isPassed ? '合格' : '不合格',
        '切屏防作弊次数': sub.switchCount,
        '提交时间': new Date(sub.submittedAt).toLocaleString()
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '成绩明细');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=exam_results_${req.params.examId}.xlsx`);
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 删除某位考生的单条答题记录（用于补考或清理误测数据）
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const sub = await prisma.submission.findUnique({
      where: { id: req.params.id },
      include: { exam: { select: { userId: true } } }
    });
    if (!sub) {
      return res.status(404).json({ success: false, message: '成绩记录不存在' });
    }
    if (!canAccessResource(req.session, sub.exam?.userId)) {
      return res.status(403).json({ success: false, message: '无权删除该成绩记录' });
    }

    await prisma.submission.delete({
      where: { id: req.params.id }
    });
    res.json({ success: true, message: '成绩记录已删除' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
