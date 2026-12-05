<template>
  <div class="min-h-screen flex bg-gray-100 relative overflow-x-hidden">
    <!-- 移动端侧边栏遮罩背景 -->
    <div
      v-if="mobileMenuOpen"
      class="fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-xs transition-opacity duration-300"
      @click="mobileMenuOpen = false"
    ></div>

    <!-- 侧边栏导航 (移动端抽屉 / 桌面端常驻) -->
    <aside
      class="fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col shadow-2xl transition-transform duration-300 ease-in-out md:static md:translate-x-0 md:shadow-lg shrink-0"
      :class="mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="p-5 flex items-center justify-between border-b border-slate-800">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-lg text-white shadow">
            AI
          </div>
          <div>
            <h1 class="font-bold text-base leading-snug">{{ platformName }}</h1>
            <p class="text-xs text-slate-400">
              {{ isDeveloper ? '👑 超级开发者模式' : '创作者工作台' }}
            </p>
          </div>
        </div>
        <!-- 移动端关闭侧边栏按钮 -->
        <button
          class="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          @click="mobileMenuOpen = false"
        >
          <el-icon :size="18"><Close /></el-icon>
        </button>
      </div>

      <!-- 用户信息卡片（已登录时） -->
      <div v-if="currentUser" class="mx-3 my-3 p-3 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-between">
        <div class="flex items-center gap-2.5 overflow-hidden">
          <div class="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
            {{ isDeveloper ? 'Dev' : 'VIP' }}
          </div>
          <div class="truncate">
            <div class="text-xs font-bold truncate">{{ currentUser.nickname }}</div>
            <div class="text-[10px] text-slate-400">
              <span v-if="isDeveloper" class="text-red-400 font-bold">全站管理权限</span>
              <span v-else-if="currentUser.isVip" class="text-amber-400 font-bold">👑 VIP 会员</span>
              <span v-else class="text-blue-300">免费额度: {{ currentUser.freeQuota }}次</span>
            </div>
          </div>
        </div>
        <button v-if="!isDeveloper && !currentUser.isVip" class="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-slate-900 text-[10px] font-bold rounded-md" @click="openPayModal">
          升级VIP
        </button>
      </div>

      <nav class="flex-1 p-3 space-y-1 overflow-y-auto">
        <router-link
          to="/admin/ai-generate"
          class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
          :class="$route.name === 'AiGenerate' ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'"
          @click="mobileMenuOpen = false"
        >
          <el-icon><MagicStick /></el-icon>
          AI 智能出题
        </router-link>

        <router-link
          to="/admin/import-bank"
          class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
          :class="$route.name === 'ImportBank' ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'"
          @click="mobileMenuOpen = false"
        >
          <el-icon><UploadFilled /></el-icon>
          直接上传题库
        </router-link>

        <router-link
          to="/admin/exams"
          class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
          :class="['ExamList', 'ExamEditor'].includes($route.name) ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'"
          @click="mobileMenuOpen = false"
        >
          <el-icon><Document /></el-icon>
          {{ isDeveloper ? '全站试卷库管理' : '我的试卷库' }}
        </router-link>

        <router-link
          to="/admin/qr-manager"
          class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
          :class="$route.name === 'QrManager' ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'"
          @click="mobileMenuOpen = false"
        >
          <el-icon><FullScreen /></el-icon>
          {{ isDeveloper ? '全站活码管理' : '我的二维码活码' }}
        </router-link>

        <!-- 开发者专属菜单 -->
        <template v-if="isDeveloper">
          <div class="pt-3 pb-1 px-3 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
            开发者管理专区
          </div>

          <router-link
            to="/admin/developer"
            class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
            :class="$route.name === 'DeveloperCenter' ? 'bg-indigo-600 text-white shadow' : 'text-indigo-300 hover:bg-slate-800'"
            @click="mobileMenuOpen = false"
          >
            <el-icon><DataAnalysis /></el-icon>
            变现中心与订单收入
          </router-link>

          <router-link
            to="/admin/settings"
            class="flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
            :class="$route.name === 'Settings' ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'"
            @click="mobileMenuOpen = false"
          >
            <el-icon><Setting /></el-icon>
            平台品牌与支付设置
          </router-link>
        </template>

        <!-- 普通用户开通 VIP 入口 -->
        <template v-else>
          <div class="pt-4 px-1">
            <button
              class="w-full p-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
              @click="openPayModal"
            >
              <span>👑</span>
              <span>{{ currentUser?.isVip ? 'VIP 会员权益特权' : '立即解锁 VIP 无限出题' }}</span>
            </button>
          </div>
        </template>
      </nav>

      <div class="p-4 border-t border-slate-800 text-xs text-slate-400 flex items-center justify-between">
        <span class="truncate">搬瓦工 7×24h 在线</span>
        <button v-if="currentUser" class="text-red-400 hover:underline" @click="handleLogout">退出</button>
      </div>
    </aside>

    <!-- 右侧主内容区域 -->
    <div class="flex-1 flex flex-col min-w-0">
      <!-- 顶部 Header -->
      <header class="bg-white border-b border-gray-200 px-3.5 md:px-6 py-3 md:py-4 flex items-center justify-between shadow-xs sticky top-0 z-30">
        <div class="flex items-center gap-2 md:gap-3 min-w-0">
          <!-- 移动端汉堡折叠按钮 -->
          <button
            class="p-2 -ml-1 rounded-lg text-gray-600 hover:text-gray-900 hover:bg-gray-100 md:hidden focus:outline-none flex items-center justify-center shrink-0"
            @click="mobileMenuOpen = !mobileMenuOpen"
            title="打开菜单"
          >
            <el-icon :size="20"><Operation /></el-icon>
          </button>

          <h2 class="text-base md:text-lg font-bold text-gray-800 truncate">
            {{ $route.meta.title || '后台管理系统' }}
          </h2>
          <el-tag v-if="isDeveloper" type="danger" effect="plain" size="small" class="rounded-full hidden sm:inline-flex shrink-0">开发者模式</el-tag>
          <el-tag v-else-if="currentUser?.isVip" type="warning" effect="plain" size="small" class="rounded-full hidden sm:inline-flex shrink-0">👑 VIP 创作者</el-tag>
        </div>

        <div class="flex items-center gap-2 md:gap-3 shrink-0">
          <!-- 手机扫码直达后台弹窗按钮 (桌面端显示) -->
          <el-button
            size="small"
            type="info"
            plain
            class="hidden sm:inline-flex items-center font-medium"
            @click="showMobileQrdialog = true"
          >
            <el-icon class="mr-1"><Cellphone /></el-icon>
            手机访问
          </el-button>

          <!-- 登录/状态控制 -->
          <div v-if="!currentUser">
            <el-button type="success" size="small" class="font-bold shadow-sm" @click="openLoginModal">
              <span class="hidden sm:inline">微信扫码登录 / 开发者</span>
              <span class="sm:hidden">登录</span>
            </el-button>
          </div>

          <div v-else class="flex items-center gap-2">
            <span class="text-xs text-gray-600 hidden sm:inline truncate max-w-[100px]">{{ currentUser.nickname }}</span>
            <el-button v-if="!isDeveloper && !currentUser.isVip" type="warning" size="small" plain @click="openPayModal">
              升级VIP
            </el-button>
          </div>

          <el-button type="primary" size="small" plain @click="$router.push('/admin/ai-generate')">
            <span class="hidden sm:inline">+ 快速出题</span>
            <span class="sm:hidden">+ 出题</span>
          </el-button>
        </div>
      </header>

      <!-- 页面内容槽 -->
      <main class="flex-1 p-3.5 md:p-6 overflow-y-auto">
        <router-view />
      </main>
    </div>

    <!-- 手机端扫码访问后台弹窗 -->
    <el-dialog
      v-model="showMobileQrdialog"
      title="📱 手机扫码直达后台管理"
      width="92%"
      style="max-width: 420px"
      center
      destroy-on-close
    >
      <div class="flex flex-col items-center text-center space-y-4 py-2">
        <div class="p-4 bg-white border border-gray-200 rounded-2xl shadow-sm">
          <qrcode-vue :value="mobileAccessUrl" :size="200" level="H" />
        </div>
        <div>
          <p class="text-sm font-bold text-gray-800">使用微信或手机自带相机/浏览器扫描</p>
          <p class="text-xs text-gray-500 mt-1">即可在手机上随时随地查看试卷库、考生成绩明细与统计图表</p>
        </div>
        <div class="w-full bg-slate-50 p-3 rounded-xl text-left border border-slate-200 text-xs text-slate-600 space-y-1">
          <div class="font-bold text-slate-800">💡 快捷提示（保存到桌面秒变 App）：</div>
          <div>• <strong>苹果 Safari</strong>：底部点击「分享」按钮 ➔ 选择「添加到主屏幕」</div>
          <div>• <strong>安卓浏览器 / Chrome</strong>：右上角菜单 ➔ 选择「添加到主屏幕」</div>
          <div class="text-[11px] text-blue-600 pt-0.5">添加后手机桌面上将生成专属图标，随时一点即进！</div>
        </div>
        <div class="w-full text-center">
          <el-input :model-value="mobileAccessUrl" readonly size="small">
            <template #append>
              <el-button @click="copyMobileUrl">复制网址</el-button>
            </template>
          </el-input>
        </div>
      </div>
    </el-dialog>

    <!-- 弹窗挂载 -->
    <WeChatLoginModal ref="loginModalRef" @login-success="onLoginSuccess" />
    <PayVipModal ref="payModalRef" @pay-success="onPaySuccess" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { ElMessage } from 'element-plus';
import QrcodeVue from 'qrcode.vue';
import api from '../../utils/api';
import WeChatLoginModal from '../../components/WeChatLoginModal.vue';
import PayVipModal from '../../components/PayVipModal.vue';

const platformName = ref('AI 智能考试平台');
const currentUser = ref(null);
const loginModalRef = ref(null);
const payModalRef = ref(null);

// 移动端响应式与快捷扫码状态
const mobileMenuOpen = ref(false);
const showMobileQrdialog = ref(false);
const mobileAccessUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/admin/exams`;
  }
  return 'http://67.216.203.127:8080/admin/exams';
});

const copyMobileUrl = async () => {
  try {
    await navigator.clipboard.writeText(mobileAccessUrl.value);
    ElMessage.success('手机后台网址已成功复制到剪贴板！');
  } catch (err) {
    ElMessage.info('复制失败，请手动长按复制');
  }
};

const isDeveloper = computed(() => {
  return currentUser.value && currentUser.value.role === 'developer';
});

const fetchCurrentUser = async () => {
  try {
    const res = await api.get('/auth/me');
    if (res.data.success && res.data.data) {
      currentUser.value = res.data.data;
    } else {
      currentUser.value = null;
    }
  } catch (err) {
    currentUser.value = null;
  }
};

const openLoginModal = () => {
  loginModalRef.value?.open();
};

const openPayModal = () => {
  if (!currentUser.value) {
    ElMessage.warning('请先点击登录后再购买套餐！');
    loginModalRef.value?.open();
    return;
  }
  payModalRef.value?.open();
};

const onLoginSuccess = (user) => {
  currentUser.value = user;
  // 登录后刷新页面，让当前视图立即以新身份拉取最新数据
  window.location.reload();
};

const onPaySuccess = () => {
  fetchCurrentUser();
};

const handleLogout = () => {
  localStorage.removeItem('token');
  currentUser.value = null;
  ElMessage.info('已退出当前模式');
  window.location.reload();
};

const handleOpenLoginEvent = () => {
  loginModalRef.value?.open();
};

onMounted(async () => {
  window.addEventListener('open-login-modal', handleOpenLoginEvent);
  fetchCurrentUser();
  try {
    const res = await api.get('/config');
    if (res.data.success && res.data.data) {
      if (res.data.data.platformName) {
        platformName.value = res.data.data.platformName;
      }
      // 同步自定义域名到 localStorage，保证所有二维码链接与后台设置一致
      if (res.data.data.customDomain && res.data.data.customDomain.trim()) {
        localStorage.setItem('customDomain', res.data.data.customDomain.trim());
      } else {
        localStorage.removeItem('customDomain');
      }
    }
  } catch (err) {}
});

onUnmounted(() => {
  window.removeEventListener('open-login-modal', handleOpenLoginEvent);
});
</script>
