<template>
  <div class="min-h-screen bg-slate-50 flex flex-col justify-between relative">
    <!-- 轻量级顶部悬浮提示 Toast (零第三方 UI 库依赖) -->
    <div
      v-if="toast.visible"
      class="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-bold flex items-center gap-2 max-w-[90vw] transition-all"
      :class="toastClass"
    >
      <span>{{ toast.icon }}</span>
      <span>{{ toast.message }}</span>
    </div>

    <!-- 顶部状态吸顶 Header (实时考试进度与倒计时) -->
    <header v-if="exam" class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 py-2.5 shadow-sm flex items-center justify-between">
      <div class="flex items-center gap-2 overflow-hidden mr-2">
        <span class="text-lg">📝</span>
        <div class="truncate">
          <h1 class="font-bold text-gray-900 text-sm truncate max-w-[180px] sm:max-w-xs">{{ exam.title }}</h1>
          <p class="text-[11px] text-gray-400">已作答 <span class="font-bold text-blue-600">{{ answeredCount }}</span> / {{ exam.questions.length }} 题</p>
        </div>
      </div>

      <div class="flex items-center gap-2.5 shrink-0">
        <!-- 倒计时 (若有限时) -->
        <div v-if="exam.durationMinutes > 0" class="flex items-center gap-1 bg-red-50 text-red-600 px-2.5 py-1 rounded-full text-xs font-bold border border-red-100">
          <span>⏱️</span>
          <span>{{ formatCountdown(remainingSeconds) }}</span>
        </div>
        <div v-else class="text-[11px] text-gray-400 hidden sm:inline-block">
          ⏱️ 不限时
        </div>

        <button
          type="button"
          class="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold px-3.5 py-1.5 rounded-lg shadow-sm transition"
          @click="handlePreSubmit"
        >
          交卷
        </button>
      </div>
    </header>

    <!-- 加载中状态 -->
    <main v-if="loading && !exam" class="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div class="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-3"></div>
      <p class="text-sm font-bold text-gray-700">正在急速加载考卷...</p>
    </main>

    <!-- 加载失败/二维码异常兜底屏 -->
    <main v-else-if="loadError && !loading" class="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div class="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-3xl font-bold mb-4 shadow-sm">
        ⚠️
      </div>
      <h3 class="text-base font-bold text-gray-900 mb-1">未能获取到试卷信息</h3>
      <p class="text-xs text-gray-500 max-w-xs mb-5">{{ loadErrorMessage || '该二维码可能已过期或系统正在更新' }}</p>
      <button
        type="button"
        class="bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-6 py-2.5 rounded-full shadow transition active:scale-95"
        @click="fetchExamData"
      >
        重新加载
      </button>
    </main>

    <!-- 主答题内容区：扫码秒开全卷，零阻断直达考题 -->
    <main v-else-if="exam && !loadError" class="flex-1 max-w-2xl mx-auto w-full p-4 space-y-4 pb-28">
      <!-- 1. 试卷卷头信息卡片 -->
      <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-200/80 space-y-3">
        <div class="space-y-1">
          <div class="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
            <span>●</span> 手机在线考试 · 问卷星模式 <span>●</span>
          </div>
          <h2 class="text-xl font-black text-gray-900 tracking-tight leading-snug">{{ exam.title }}</h2>
          <p class="text-xs text-gray-500 leading-relaxed">{{ exam.description || '请仔细审题并如实作答，答题完毕后点击页面底部提交试卷。' }}</p>
        </div>

        <!-- 试卷核心参数 -->
        <div class="grid grid-cols-4 gap-2 pt-1 border-t border-gray-100 text-center">
          <div class="bg-gray-50/80 p-2 rounded-xl">
            <div class="text-[10px] text-gray-400">试卷总分</div>
            <div class="text-xs font-black text-gray-900 mt-0.5">{{ exam.totalScore }} 分</div>
          </div>
          <div class="bg-gray-50/80 p-2 rounded-xl">
            <div class="text-[10px] text-gray-400">及格线</div>
            <div class="text-xs font-black text-green-600 mt-0.5">{{ exam.passScore }} 分</div>
          </div>
          <div class="bg-gray-50/80 p-2 rounded-xl">
            <div class="text-[10px] text-gray-400">考试限时</div>
            <div class="text-xs font-black text-blue-600 mt-0.5">{{ exam.durationMinutes > 0 ? exam.durationMinutes + '分' : '不限时' }}</div>
          </div>
          <div class="bg-gray-50/80 p-2 rounded-xl">
            <div class="text-[10px] text-gray-400">题目总数</div>
            <div class="text-xs font-black text-purple-600 mt-0.5">{{ exam.questions.length }} 题</div>
          </div>
        </div>

        <div v-if="exam.examRules?.preventCheating" class="bg-amber-50 border border-amber-200/60 rounded-xl p-2.5 text-[11px] text-amber-800 flex items-center gap-1.5">
          <span>🛡️</span>
          <span><b>考试防作弊开启</b>：系统全程监控切屏，频繁切屏将触发强制交卷，请诚信作答！</span>
        </div>
      </div>

      <!-- 2. 卷头考生档案输入区 -->
      <div
        id="candidate-info-section"
        class="bg-white p-5 rounded-2xl shadow-sm border transition-all duration-300"
        :class="nameHighlight ? 'border-red-400 ring-2 ring-red-100' : 'border-blue-100/80'"
      >
        <div class="flex items-center justify-between mb-3 border-b pb-2">
          <div class="flex items-center gap-1.5">
            <span class="text-base">📋</span>
            <span class="font-bold text-sm text-gray-800">考生基本信息登记</span>
          </div>
          <span class="text-[11px] text-gray-400">免注册 · 填姓名即可交卷出分</span>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block font-bold text-gray-700 mb-1">
              考生真实姓名 <span v-if="requiredFields.includes('name')" class="text-red-500">* (必填)</span>
            </label>
            <input
              ref="nameInputRef"
              v-model="userInfoForm.name"
              type="text"
              placeholder="请输入您的真实姓名（用于成绩归档）"
              class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
              @input="nameHighlight = false"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold text-gray-600 mb-1">
                学号 / 工号 <span v-if="requiredFields.includes('student_id')" class="text-red-500">* (必填)</span>
              </label>
              <input
                v-model="userInfoForm.student_id"
                type="text"
                :placeholder="requiredFields.includes('student_id') ? '请输入学号或工号（必填）' : '请输入学号或工号（选填）'"
                class="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
                @input="nameHighlight = false"
              />
            </div>

            <div>
              <label class="block font-semibold text-gray-600 mb-1">
                班级 / 部门 / 班组 <span v-if="requiredFields.includes('department')" class="text-red-500">* (必填)</span>
              </label>
              <input
                v-model="userInfoForm.department"
                type="text"
                :placeholder="requiredFields.includes('department') ? '请输入部门或班组（必填）' : '例如：施工一组 / 运维部（选填）'"
                class="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
                @input="nameHighlight = false"
              />
            </div>

            <div v-if="requiredFields.includes('phone')" class="sm:col-span-2">
              <label class="block font-semibold text-gray-600 mb-1">
                手机号码 <span class="text-red-500">* (必填)</span>
              </label>
              <input
                v-model="userInfoForm.phone"
                type="tel"
                placeholder="请输入您的手机号码（必填）"
                class="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
                @input="nameHighlight = false"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 3. 全部题目列表 -->
      <div
        v-for="(q, idx) in exam.questions"
        :key="q.id"
        :id="'question-item-' + q.id"
        class="bg-white p-5 rounded-2xl shadow-sm border border-gray-200 space-y-3 transition-all"
      >
        <div class="flex items-center justify-between text-xs border-b border-gray-100 pb-2.5">
          <div class="flex items-center gap-1.5">
            <span class="font-extrabold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md text-xs">
              第 {{ idx + 1 }} 题
            </span>
            <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold" :class="getTypeBadgeClass(q.type)">
              {{ getTypeName(q.type) }}
            </span>
          </div>
          <span class="font-bold text-gray-500">{{ q.score }} 分</span>
        </div>

        <div class="text-[15px] font-bold text-gray-900 leading-relaxed whitespace-pre-line">
          {{ q.stem }}
        </div>

        <!-- 单选题 -->
        <div v-if="q.type === 'single_choice'" class="space-y-2.5 pt-1">
          <div
            v-for="(opt, oIdx) in q.options"
            :key="oIdx"
            class="p-3.5 rounded-xl border text-sm flex items-start gap-3 cursor-pointer transition active:scale-[0.99]"
            :class="userAnswers[q.id] === opt
              ? 'border-blue-500 bg-blue-50/70 text-blue-900 font-bold shadow-sm'
              : 'border-gray-200 bg-white hover:bg-gray-50/80 text-gray-700'"
            @click="userAnswers[q.id] = opt; resetIdleTimer()"
          >
            <div
              class="w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 transition"
              :class="userAnswers[q.id] === opt ? 'bg-blue-600 text-white border-blue-600' : 'text-gray-500 border-gray-300 bg-gray-50'"
            >
              {{ String.fromCharCode(65 + oIdx) }}
            </div>
            <span class="flex-1 leading-normal pt-0.5">{{ opt }}</span>
          </div>
        </div>

        <!-- 多选题 -->
        <div v-else-if="q.type === 'multi_choice'" class="space-y-2.5 pt-1">
          <div class="text-[11px] text-amber-600 font-semibold mb-1">（多选，请勾选所有正确选项）</div>
          <div
            v-for="(opt, oIdx) in q.options"
            :key="oIdx"
            class="p-3.5 rounded-xl border text-sm flex items-start gap-3 cursor-pointer transition active:scale-[0.99]"
            :class="userAnswers[q.id]?.includes(opt)
              ? 'border-purple-500 bg-purple-50/60 text-purple-900 font-bold shadow-sm'
              : 'border-gray-200 bg-white hover:bg-gray-50/80 text-gray-700'"
            @click="toggleMultiChoice(q.id, opt)"
          >
            <div
              class="w-6 h-6 rounded-md border flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 transition"
              :class="userAnswers[q.id]?.includes(opt) ? 'bg-purple-600 text-white border-purple-600' : 'text-gray-400 border-gray-300 bg-gray-50'"
            >
              <span v-if="userAnswers[q.id]?.includes(opt)">✓</span>
              <span v-else>{{ String.fromCharCode(65 + oIdx) }}</span>
            </div>
            <span class="flex-1 leading-normal pt-0.5">{{ opt }}</span>
          </div>
        </div>

        <!-- 判断题 -->
        <div v-else-if="q.type === 'true_false'" class="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            class="py-3.5 rounded-xl border text-sm font-bold transition flex items-center justify-center gap-2 active:scale-95"
            :class="userAnswers[q.id] === '正确'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-200'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'"
            @click="userAnswers[q.id] = '正确'; resetIdleTimer()"
          >
            <span class="text-base">✓</span> 正确
          </button>
          <button
            type="button"
            class="py-3.5 rounded-xl border text-sm font-bold transition flex items-center justify-center gap-2 active:scale-95"
            :class="userAnswers[q.id] === '错误'
              ? 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-200'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'"
            @click="userAnswers[q.id] = '错误'; resetIdleTimer()"
          >
            <span class="text-base">✕</span> 错误
          </button>
        </div>

        <!-- 填空题 & 简答题 -->
        <div v-else-if="q.type === 'short_answer'" class="pt-1">
          <textarea
            v-model="userAnswers[q.id]"
            rows="4"
            placeholder="请在此输入您的论述或答题要点..."
            class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
            @input="resetIdleTimer"
          ></textarea>
        </div>
        <div v-else-if="q.type === 'fill_blank'" class="pt-1">
          <input
            v-model="userAnswers[q.id]"
            type="text"
            placeholder="请在此填写您的答案..."
            class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition bg-white text-gray-900"
            @input="resetIdleTimer"
          />
        </div>
      </div>
    </main>

    <!-- 4. 底部吸底操作浮动栏 -->
    <footer v-if="exam && !loadError" class="sticky bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-gray-200 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
      <div class="max-w-2xl mx-auto flex items-center justify-between gap-4">
        <div class="flex-1">
          <div class="flex items-center justify-between text-xs mb-1.5">
            <span class="font-bold text-gray-700">答题进度</span>
            <span class="font-extrabold text-blue-600">{{ answeredCount }} / {{ exam.questions.length }} 题</span>
          </div>
          <div class="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              class="h-full bg-blue-600 rounded-full transition-all duration-300"
              :style="{ width: Math.round((answeredCount / (exam.questions.length || 1)) * 100) + '%' }"
            ></div>
          </div>
        </div>

        <button
          type="button"
          class="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 active:scale-95 text-white font-extrabold px-6 py-3 rounded-xl shadow-md text-sm shrink-0 flex items-center gap-1.5 transition"
          :disabled="submitting"
          @click="handlePreSubmit"
        >
          <span v-if="submitting" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
          <span>{{ submitting ? '正在交卷...' : '🚀 提交试卷' }}</span>
        </button>
      </div>
    </footer>

    <!-- 交卷二次确认弹窗 -->
    <div v-if="confirmModal.visible" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-4">
        <h3 class="text-base font-black text-gray-900 text-center">交卷确认</h3>
        <p class="text-sm text-gray-600 text-center leading-relaxed">{{ confirmModal.message }}</p>
        <div class="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            class="py-2.5 rounded-xl border border-gray-300 text-gray-700 font-bold text-sm hover:bg-gray-50 active:scale-95 transition"
            @click="confirmModal.visible = false"
          >
            {{ confirmModal.cancelText }}
          </button>
          <button
            type="button"
            class="py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow active:scale-95 transition"
            @click="confirmModal.visible = false; executeSubmit()"
          >
            {{ confirmModal.confirmText }}
          </button>
        </div>
      </div>
    </div>

    <!-- 切屏警告弹窗 -->
    <div v-if="showCheatingWarning" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-4 text-center">
        <h3 class="text-base font-black text-gray-900">⚠️ 切屏监控警告</h3>
        <div class="space-y-2">
          <p class="text-red-600 font-bold text-base">检测到您离开了考试页面！</p>
          <p class="text-xs text-gray-500 leading-relaxed">
            系统已记录您的切屏行为（当前已切屏: <b class="text-red-600 font-bold">{{ switchCount }}</b> 次）。达到 {{ maxSwitchCount }} 次将强制自动交卷！
          </p>
        </div>
        <button
          type="button"
          class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow active:scale-95 transition"
          @click="showCheatingWarning = false"
        >
          我已知晓，继续答题
        </button>
      </div>
    </div>

    <!-- 无操作检测超时提醒弹窗 -->
    <div v-if="showIdleWarning" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-4 text-center">
        <h3 class="text-base font-black text-gray-900">⏱️ 无操作提醒</h3>
        <div class="space-y-2">
          <p class="text-amber-600 font-bold text-base">您已较长时间未操作试卷！</p>
          <p class="text-xs text-gray-500">为防止替考，若 <b class="text-red-500">{{ idleCountdown }}</b> 秒内无响应将自动提交试卷。</p>
        </div>
        <button
          type="button"
          class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow active:scale-95 transition"
          @click="resetIdleTimer"
        >
          恢复答题状态
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

const loading = ref(false);
const submitting = ref(false);
const loadError = ref(false);
const loadErrorMessage = ref('');
const exam = ref(null);

const nameInputRef = ref(null);
const nameHighlight = ref(false);

const toast = reactive({ visible: false, message: '', type: 'info', icon: 'ℹ️' });
let toastTimer = null;
const showToast = (message, type = 'info') => {
  clearTimeout(toastTimer);
  const icons = { success: '✅', warning: '⚠️', error: '❌', info: 'ℹ️' };
  toast.message = message;
  toast.type = type;
  toast.icon = icons[type] || 'ℹ️';
  toast.visible = true;
  toastTimer = setTimeout(() => {
    toast.visible = false;
  }, 3200);
};

const toastClass = computed(() => {
  if (toast.type === 'success') return 'bg-emerald-600 text-white';
  if (toast.type === 'warning') return 'bg-amber-500 text-white';
  if (toast.type === 'error') return 'bg-red-600 text-white';
  return 'bg-slate-800 text-white';
});

const confirmModal = reactive({
  visible: false,
  message: '',
  confirmText: '确认交卷',
  cancelText: '继续作答'
});

const userInfoForm = reactive({
  name: '',
  student_id: '',
  department: '',
  phone: ''
});

const requiredFields = ref(['name']);
const userAnswers = reactive({});

// 倒计时与防作弊监控
const remainingSeconds = ref(0);
let timerInterval = null;
const switchCount = ref(0);
const showCheatingWarning = ref(false);
const maxSwitchCount = computed(() => {
  const n = Number(exam.value?.examRules?.maxSwitchCount);
  return n > 0 ? n : 3;
});

// 无操作检测
const showIdleWarning = ref(false);
const idleCountdown = ref(10);
let idleTimer = null;
let idleCountdownInterval = null;

// 已作答数量统计
const answeredCount = computed(() => {
  if (!exam.value?.questions) return 0;
  return Object.values(userAnswers).filter(val => {
    if (Array.isArray(val)) return val.length > 0;
    return val !== undefined && val !== null && String(val).trim() !== '';
  }).length;
});

const getTypeName = (type) => {
  const map = {
    single_choice: '单选题',
    multi_choice: '多选题',
    true_false: '判断题',
    fill_blank: '填空题',
    short_answer: '简答题'
  };
  return map[type] || '题目';
};

const getTypeBadgeClass = (type) => {
  const map = {
    single_choice: 'bg-blue-50 text-blue-600',
    multi_choice: 'bg-purple-50 text-purple-600',
    true_false: 'bg-emerald-50 text-emerald-600',
    fill_blank: 'bg-amber-50 text-amber-600',
    short_answer: 'bg-slate-100 text-slate-700'
  };
  return map[type] || 'bg-gray-100 text-gray-600';
};

const formatCountdown = (sec) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

// 应用加载好的试卷数据
const applyExamPayload = (examData) => {
  exam.value = examData;
  requiredFields.value = exam.value.requiredFields || ['name'];

  exam.value.questions.forEach(q => {
    if (q.type === 'multi_choice') {
      userAnswers[q.id] = [];
    }
  });

  if (exam.value.durationMinutes > 0) {
    remainingSeconds.value = exam.value.durationMinutes * 60;
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      remainingSeconds.value--;
      if (remainingSeconds.value <= 0) {
        clearInterval(timerInterval);
        showToast('考试限时已到，系统正在自动为您交卷...', 'warning');
        executeSubmit();
      }
    }, 1000);
  }

  bindAntiCheating();
  resetIdleTimer();
};

// 获取试卷数据（优先读取服务端首包直出预注入数据，实现 0 额外请求秒开！）
const fetchExamData = async () => {
  const codeKey = route.params.codeKey;
  if (typeof window !== 'undefined' && window.__PRELOADED_EXAM__) {
    const pre = window.__PRELOADED_EXAM__;
    window.__PRELOADED_EXAM__ = null;
    if (pre.codeKey === codeKey) {
      if (pre.success && pre.data?.exam) {
        applyExamPayload(pre.data.exam);
        return;
      } else if (!pre.success) {
        loadError.value = true;
        loadErrorMessage.value = pre.message || '试卷暂不可用';
        return;
      }
    }
  }

  loading.value = true;
  loadError.value = false;
  loadErrorMessage.value = '';

  try {
    const response = await fetch(`/api/qr/redirect/${encodeURIComponent(codeKey)}`);
    const data = await response.json();
    if (response.ok && data?.success && data?.data?.exam) {
      applyExamPayload(data.data.exam);
    } else {
      throw new Error(data?.message || '试卷信息异常');
    }
  } catch (err) {
    console.error('fetchExamData error:', err);
    loadError.value = true;
    loadErrorMessage.value = err.message || '加载试卷失败，请重试';
    showToast(loadErrorMessage.value, 'error');
  } finally {
    loading.value = false;
  }
};

const toggleMultiChoice = (qId, option) => {
  if (!userAnswers[qId]) userAnswers[qId] = [];
  const idx = userAnswers[qId].indexOf(option);
  if (idx > -1) {
    userAnswers[qId].splice(idx, 1);
  } else {
    userAnswers[qId].push(option);
  }
  resetIdleTimer();
};

// 切屏监听
const handleVisibilityChange = () => {
  if (document.hidden && exam.value?.examRules?.preventCheating) {
    switchCount.value++;
    showCheatingWarning.value = true;
    if (switchCount.value >= maxSwitchCount.value) {
      showToast(`频繁切屏超过 ${maxSwitchCount.value} 次上限，系统强制交卷！`, 'error');
      executeSubmit();
    }
  }
};

let lastActivityReset = 0;
const handleUserActivity = () => {
  if (showIdleWarning.value) return;
  const now = Date.now();
  if (now - lastActivityReset > 3000) {
    lastActivityReset = now;
    resetIdleTimer();
  }
};

const bindAntiCheating = () => {
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('scroll', handleUserActivity);
  window.removeEventListener('touchstart', handleUserActivity);
  window.addEventListener('scroll', handleUserActivity, { passive: true });
  window.addEventListener('touchstart', handleUserActivity, { passive: true });
};

// 无操作检测
const resetIdleTimer = () => {
  showIdleWarning.value = false;
  clearInterval(idleCountdownInterval);
  clearTimeout(idleTimer);

  const idleSeconds = Number(exam.value?.examRules?.idleTimeoutSeconds) || 120;
  idleTimer = setTimeout(() => {
    showIdleWarning.value = true;
    idleCountdown.value = 10;
    idleCountdownInterval = setInterval(() => {
      idleCountdown.value--;
      if (idleCountdown.value <= 0) {
        clearInterval(idleCountdownInterval);
        executeSubmit();
      }
    }, 1000);
  }, idleSeconds * 1000);
};

// 交卷前校验
const handlePreSubmit = async () => {
  const fieldLabels = {
    name: '姓名',
    student_id: '学号 / 工号',
    department: '部门 / 班级',
    phone: '手机号码'
  };

  for (const field of requiredFields.value) {
    if (fieldLabels[field] && !String(userInfoForm[field] || '').trim()) {
      showToast(`请在试卷顶部填写您的【${fieldLabels[field]}】后再交卷！`, 'warning');
      nameHighlight.value = true;
      const target = document.getElementById('candidate-info-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (field === 'name') {
        await nextTick();
        nameInputRef.value?.focus?.();
      }
      return;
    }
  }

  const totalQuestions = exam.value?.questions?.length || 0;
  const unAnswered = totalQuestions - answeredCount.value;

  if (unAnswered > 0) {
    confirmModal.message = `您还有 ${unAnswered} 道题目尚未作答，确定现在提交试卷吗？`;
    confirmModal.confirmText = '确定交卷';
    confirmModal.cancelText = '继续作答';
    confirmModal.visible = true;
  } else {
    confirmModal.message = '所有题目已作答完毕，确定提交试卷吗？交卷后将实时出分。';
    confirmModal.confirmText = '确认提交';
    confirmModal.cancelText = '再检查一下';
    confirmModal.visible = true;
  }
};

// 执行交卷提交
const executeSubmit = async () => {
  if (submitting.value || !exam.value) return;
  clearInterval(timerInterval);
  clearTimeout(idleTimer);
  clearInterval(idleCountdownInterval);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('scroll', handleUserActivity);
  window.removeEventListener('touchstart', handleUserActivity);

  submitting.value = true;
  try {
    const payload = {
      examId: exam.value.id,
      userInfo: userInfoForm,
      answers: userAnswers,
      switchCount: switchCount.value
    };

    const response = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const resData = await response.json();

    if (response.ok && resData?.success) {
      const resultPayload = resData.data;
      const subId = resultPayload?.submissionId;
      try {
        if (subId) {
          sessionStorage.setItem(`exam_result_${subId}`, JSON.stringify(resultPayload));
        }
      } catch (e) {}
      showToast('试卷提交成功！正在生成成绩单...', 'success');
      router.push({
        name: 'ExamResult',
        query: subId ? { id: subId } : { resultData: JSON.stringify(resultPayload) }
      });
    } else {
      throw new Error(resData?.message || '提交失败');
    }
  } catch (err) {
    console.error('submit error:', err);
    showToast(err.message || '交卷失败，请重试', 'error');
  } finally {
    submitting.value = false;
  }
};

onMounted(fetchExamData);

onUnmounted(() => {
  clearTimeout(toastTimer);
  clearInterval(timerInterval);
  clearTimeout(idleTimer);
  clearInterval(idleCountdownInterval);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('scroll', handleUserActivity);
  window.removeEventListener('touchstart', handleUserActivity);
});
</script>
