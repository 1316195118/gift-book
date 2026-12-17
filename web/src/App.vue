<template>
  <div id="app-shell">
    <PolicyScreen v-if="publicPolicy" :kind="publicPolicy" />
    <template v-else>
      <ActivityBar />
      <VisitScreen v-if="st.visitToken" />
      <GuestScreen v-else-if="st.guestToken" />
      <template v-else>
        <FamilyGate v-if="st.familyGate" />
        <AuthGate v-if="st.authGate" :mode="st.authGateMode" @submitted="onAuthSuccess" @cancel="st.authGate = false" />
        <component :is="currentView" :key="st.route" />
        <AppModal />
        <InstallBanner />
        <OfflineToast />
        <QrFloat />
        <ToastStack />
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, watch } from 'vue'
import { state as st, setBodyTheme } from './store.js'
import { eventTheme, themeForCategory } from './lib/content.js'
import ActivityBar from './components/ActivityBar.vue'
import AuthGate from './components/AuthGate.vue'
import FamilyGate from './components/FamilyGate.vue'
import HomeScreen from './views/HomeScreen.vue'
import AppModal from './components/AppModal.vue'
import InstallBanner from './components/InstallBanner.vue'
import OfflineToast from './components/OfflineToast.vue'
import QrFloat from './components/QrFloat.vue'
import ToastStack from './components/ToastStack.vue'
import ViewLoading from './components/ViewLoading.vue'
import { bootstrap } from './bootstrap.js'
import { showTemplates, showHelpDialog } from './lib/actions.js'
import { showHomeSettings } from './lib/home-settings.js'
import { applyPageMeta } from './lib/page-meta.js'
import { loadMainView } from './lib/view-loader.js'
import { loadEvents } from './bootstrap.js'
import { refreshNetwork } from './lib/network.js'
import { flushQueueIfOnline } from './lib/autoflush.js'

const normalizedPath = window.location.pathname.replace(/\/+$/, '') || '/'
const publicPolicy = normalizedPath === '/privacy' || normalizedPath === '/terms'
  ? normalizedPath.slice(1)
  : ''

const viewLoaders = {
  // 按需加载宾客公开页。
  guest: () => import('./views/GuestScreen.vue'),
  // 按需加载来访公开页。
  visit: () => import('./views/VisitScreen.vue'),
  // 按需加载账簿模板选择页。
  template: () => import('./views/TemplateScreen.vue'),
  // 按需加载新账簿设置页。
  setup: () => import('./views/SetupScreen.vue'),
  main: loadMainView,
}

// 创建带加载和错误状态的异步视图组件。
function asyncView(loader) {
  return defineAsyncComponent({
    loader,
    delay: 160,
    timeout: 15000,
    loadingComponent: ViewLoading,
    errorComponent: ViewLoading,
  })
}

const GuestScreen = asyncView(viewLoaders.guest)
const VisitScreen = asyncView(viewLoaders.visit)
const TemplateScreen = asyncView(viewLoaders.template)
const SetupScreen = asyncView(viewLoaders.setup)
const MainScreen = asyncView(viewLoaders.main)
const PolicyScreen = asyncView(() => import('./views/PolicyScreen.vue'))

const currentView = computed(() => (
  st.visitToken ? VisitScreen : st.guestToken ? GuestScreen : ({
    home: HomeScreen,
    template: TemplateScreen,
    setup: SetupScreen,
    main: MainScreen,
  }[st.route] || HomeScreen)
))

watch(
  () => publicPolicy || (st.visitToken ? 'visit' : st.guestToken ? 'guest' : st.route),
  (route) => applyPageMeta(route),
  { immediate: true },
)

// 主题跟着「当前这本账簿」走：进入白事账簿就是素色，回到首页回到所选分类。
watch(
  () => [st.route, st.currentEvent?.id, st.currentEvent?.theme, st.homeCategory],
  () => {
    if (st.route === 'main' && st.currentEvent) setBodyTheme(eventTheme(st.currentEvent, st.homeCategory))
    else setBodyTheme(themeForCategory(st.homeCategory))
  },
  { immediate: true },
)

onMounted(() => {
  if (publicPolicy) return
  // 下拉刷新只在触屏设备上有手势：非触屏（电脑浏览器）不加载这块代码，
  // 收到首屏后再按需 import，复用账簿重载 + 待补传 + 网络探测，避免另起数据通道。
  if ('ontouchstart' in window) {
    import('./lib/pull-refresh.js').then((mod) => {
      mod.initPullRefresh(async () => {
        await Promise.allSettled([
          refreshNetwork(),
          flushQueueIfOnline(),
          loadEvents(),
        ])
      })
    }).catch(() => {})
  }
  // 宾客扫码链接是公开页：不带家庭会话、不加载账簿列表，只看这一本的名字。
  const giftToken = new URLSearchParams(window.location.search).get('gift')
  if (giftToken) {
    st.guestToken = giftToken
    return
  }
  const visitToken = new URLSearchParams(window.location.search).get('visit')
  if (visitToken) {
    st.visitToken = visitToken
    return
  }
  bootstrap().then(runInitialAction)
  window.__giftbookOnAuthSuccess = () => bootstrap({ skipAuth: true })
  scheduleViewPrefetch()
})

// 执行启动参数指定的初始页面动作。
function runInitialAction() {
  const action = new URLSearchParams(window.location.search).get('action')
  if (!['create', 'help', 'settings'].includes(action)) return
  if (action === 'create') showTemplates(st.homeCategory)
  if (action === 'help') showHelpDialog()
  if (action === 'settings') showHomeSettings()
  window.history.replaceState(null, '', '/')
}

let prefetchStarted = false
// 根据网络和页面状态安排视图预取。
function scheduleViewPrefetch() {
  if (prefetchStarted) return
  prefetchStarted = true
  const connection = navigator.connection
  const slowNetwork = connection?.saveData ||
    /(^|-)[23]g$/.test(String(connection?.effectiveType || '')) ||
    (Number.isFinite(connection?.downlink) && connection.downlink < 2)
  if (slowNetwork) return
  // 在空闲时间逐个预取页面模块，网络失败时静默忽略。
  const prefetch = (loaders) => {
    // 在浏览器空闲或延迟计时器中并行加载首批页面模块。
    const run = () => loaders.forEach((loader) => loader().catch(() => {}))
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2600 })
    else window.setTimeout(run, 700)
  }
  const pwaAppMode = document.documentElement.classList.contains('pwa-app-mode')
  // 安装态用户通常从首页直接点进账簿，优先预取这条主路径；普通浏览器仍
  // 等首页稳定后分批加载，避免与营销内容和首屏数据争抢带宽。
  window.setTimeout(() => {
    if (pwaAppMode) {
      prefetch([viewLoaders.main])
      window.setTimeout(() => prefetch([viewLoaders.template, viewLoaders.setup]), 260)
      return
    }
    // 宾客页只由带 ?gift= 的公开链接进入，首页预取它永远不会命中。
    prefetch([viewLoaders.template, viewLoaders.setup])
    window.setTimeout(() => prefetch([viewLoaders.main]), 900)
  }, pwaAppMode ? 450 : 900)
}

// 管理员登录成功后关闭登录门并刷新家庭会话。
const onAuthSuccess = () => {
  st.authGate = false
  // 管理员登录后整页重载：家庭门要重新拉取「全部家庭」列表，普通家庭状态也一起刷新。
  location.reload()
}
</script>
