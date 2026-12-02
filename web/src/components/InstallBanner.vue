<template>
  <Transition name="gb-install">
    <div v-if="visible" class="gb-install-banner" role="status" aria-label="安装到桌面">
      <span class="gb-install-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <rect x="6" y="3" width="12" height="18" rx="2.5" />
          <path d="M11 18h2" />
          <path d="M12 7v5m0 0-2-2m2 2 2-2" />
        </svg>
      </span>
      <div class="gb-install-copy">
        <b>{{ INSTALL_COPY.bannerTitle }}</b>
        <span>{{ isIOS() ? INSTALL_COPY.bannerIOS : INSTALL_COPY.bannerAndroid }}</span>
      </div>
      <button type="button" class="gb-install-add" @click="onInstall">添加</button>
      <button type="button" class="gb-install-close" title="不再提示" aria-label="不再提示" @click="onDismiss">×</button>
    </div>
  </Transition>

  <Transition name="gb-modal">
    <div v-if="iosGuide" class="gb-install-guide" role="dialog" aria-modal="true" aria-label="添加到主屏幕" @click.self="iosGuide = false">
      <div class="gb-install-guide-card">
        <button type="button" class="modal-close" aria-label="关闭" @click="iosGuide = false">×</button>
        <h3>添加到主屏幕</h3>
        <ol class="gb-install-steps">
          <li><span class="step-ico" aria-hidden="true">↗</span><div><b>点底部「分享」</b><small>Safari 中间的方框箭头</small></div></li>
          <li><span class="step-ico" aria-hidden="true">＋</span><div><b>选「添加到主屏幕」</b><small>在分享菜单里向下找</small></div></li>
          <li><span class="step-ico" aria-hidden="true">✓</span><div><b>点右上角「添加」</b><small>桌面就会出现礼簿图标</small></div></li>
        </ol>
        <p class="gb-install-guide-note">iPhone 不允许网页直接安装，需要这三步。</p>
        <button type="button" class="modal-btn-primary" @click="closeGuide">知道了</button>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  canPrompt, isIOS, initInstallPrompt, promptInstall, dismiss, INSTALL_COPY,
} from '../lib/install.js'
import { notify } from '../lib/notify.js'
import { state as st } from '../store.js'

const visible = ref(false)
const iosGuide = ref(false)

// 根据在线状态、家庭门和安装条件决定是否显示安装横幅。
function refresh() {
  // 离线时让位给网络提示；还在家庭门时也不打扰（用户尚未进入系统）。
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false
  visible.value = online && !st.familyGate && canPrompt()
}

// 记录用户关闭安装提示，并隐藏当前横幅。
function onDismiss() {
  dismiss()
  visible.value = false
}

// 启动浏览器或系统的安装到主屏流程。
async function onInstall() {
  if (isIOS()) {
    iosGuide.value = true
    return
  }
  const result = await promptInstall()
  visible.value = false
  if (result === 'accepted') notify.success('正在添加到桌面')
  else if (result === 'unavailable') notify.info('请用浏览器菜单中的「安装应用」添加')
  // dismissed：用户主动取消，不再提示
}

// 关闭手动安装说明。
function closeGuide() {
  iosGuide.value = false
  // 看过引导后暂时收起横幅，但不清 dismissed——下次进来仍可再开。
  visible.value = false
}

// 接收安装能力变化并更新横幅可见性。
function onAvailability() { refresh() }
// 打开当前设备对应的手动安装说明。
function onRequestGuide() { iosGuide.value = true }

watch(() => st.familyGate, () => refresh())

onMounted(() => {
  initInstallPrompt(onAvailability)
  window.addEventListener('gb-install-availability', onAvailability)
  window.addEventListener('gb-install-guide', onRequestGuide)
  window.addEventListener('online', onAvailability)
  window.addEventListener('offline', onAvailability)
  // 延后一拍：等 beforeinstallprompt 有机会派发，也避免首屏抢视线。
  setTimeout(refresh, 1200)
})
onBeforeUnmount(() => {
  window.removeEventListener('gb-install-availability', onAvailability)
  window.removeEventListener('gb-install-guide', onRequestGuide)
  window.removeEventListener('online', onAvailability)
  window.removeEventListener('offline', onAvailability)
})
</script>
