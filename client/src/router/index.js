import { createRouter, createWebHistory } from 'vue-router';

// C 端考生扫码页采用零 ElementPlus 极简直加载，确保移动网络 1 秒开卷
import ExamPlay from '../views/student/ExamPlay.vue';
import ExamResult from '../views/student/ExamResult.vue';

let adminUiLoaded = false;
let adminUiPromise = null;

async function ensureAdminUI(app) {
  if (adminUiLoaded) return;
  if (!adminUiPromise) {
    adminUiPromise = Promise.all([
      import('element-plus'),
      import('element-plus/dist/index.css'),
      import('@element-plus/icons-vue')
    ]).then(([epMod, , iconsMod]) => {
      app.use(epMod.default);
      for (const [key, component] of Object.entries(iconsMod)) {
        app.component(key, component);
      }
      adminUiLoaded = true;
    });
  }
  return adminUiPromise;
}

const routes = [
  {
    path: '/',
    redirect: '/admin/ai-generate'
  },
  {
    path: '/admin',
    component: () => import('../views/admin/AdminLayout.vue'),
    children: [
      { path: 'ai-generate', name: 'AiGenerate', component: () => import('../views/admin/AiGenerate.vue'), meta: { title: 'AI 智能出题' } },
      { path: 'import-bank', name: 'ImportBank', component: () => import('../views/admin/ImportBank.vue'), meta: { title: '直接上传题库' } },
      { path: 'exams', name: 'ExamList', component: () => import('../views/admin/ExamList.vue'), meta: { title: '试卷库管理' } },
      { path: 'exam-editor/:id', name: 'ExamEditor', component: () => import('../views/admin/ExamEditor.vue'), meta: { title: '试卷二次编辑' } },
      { path: 'qr-manager', name: 'QrManager', component: () => import('../views/admin/QrManager.vue'), meta: { title: '动态活码管理' } },
      { path: 'analytics/:examId', name: 'Analytics', component: () => import('../views/admin/Analytics.vue'), meta: { title: '答题数据分析与导出' } },
      { path: 'developer', name: 'DeveloperCenter', component: () => import('../views/admin/DeveloperCenter.vue'), meta: { title: '开发者变现中心' } },
      { path: 'settings', name: 'Settings', component: () => import('../views/admin/Settings.vue'), meta: { title: '平台品牌与付费设置' } }
    ]
  },
  {
    path: '/exam/:codeKey',
    name: 'ExamPlay',
    component: ExamPlay,
    meta: { title: '在线考试答题' }
  },
  {
    path: '/exam-result',
    name: 'ExamResult',
    component: ExamResult,
    meta: { title: '答题成绩单与解析' }
  }
];

export function createAppRouter(app) {
  const router = createRouter({
    history: createWebHistory(),
    routes
  });

  router.beforeEach(async (to, from, next) => {
    if (to.meta.title) {
      document.title = `${to.meta.title} - AI 智能考试平台`;
    }
    if (to.path.startsWith('/admin')) {
      try {
        await ensureAdminUI(app);
      } catch (err) {
        console.error('加载后台组件库失败:', err);
      }
    }
    next();
  });

  return router;
}

export default createAppRouter;
