<template>
  <div class="gb-about">
    <div class="gb-about-version">
      <b>电子礼簿 v{{ st.version || '—' }}</b>
      <span>构建 {{ st.build || '—' }}</span>
    </div>
    <div class="gb-about-list">
      <button type="button" class="gb-settings-item" @click="network">
        <b>网络与存储</b>
        <small>{{ net.health.text }} · 查看连接与写入状态</small>
      </button>
      <button type="button" class="gb-settings-item" id="about-large-text" @click="toggleLargeText">
        <b>文字大小</b>
        <small>{{ st.largeText ? '当前为大字，点击恢复标准字号' : '当前为标准字号，点击切换为大字' }}</small>
      </button>
      <button type="button" class="gb-settings-item" @click="toggleSound">
        <b>提示音</b>
        <small>{{ soundOn ? '已开启，录入成功会提示' : '已静音' }}</small>
      </button>
      <button type="button" class="gb-settings-item" @click="changelog">
        <b>更新说明</b>
        <small>查看每个版本新增与修复了什么</small>
      </button>
      <button type="button" class="gb-settings-item" id="about-app-update" @click="appUpdate">
        <b>程序更新</b>
        <small>当前 v{{ st.version || '—' }} · 检查并安装容器内自更新</small>
      </button>
      <button type="button" class="gb-settings-item" @click="installApp">
        <b>{{ INSTALL_COPY.settingsTitle }}</b>
        <small>{{ isStandalone() ? INSTALL_COPY.settingsStandalone : (isIOS() ? INSTALL_COPY.settingsIOS : INSTALL_COPY.settingsDefault) }}</small>
      </button>
      <button type="button" class="gb-settings-item" @click="license">
        <b>开源许可</b>
        <small>MIT License 与第三方组件说明</small>
      </button>
    </div>
    <div class="dialog-actions">
      <button type="button" class="modal-btn-ghost" @click="closeModal">关闭</button>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { state as st } from '../store.js'
import { closeModal } from '../lib/modal.js'
import { showNetworkDetails, showChangelog, showLicense, toggleLargeText } from '../lib/actions.js'
import { showAppUpdate } from '../lib/app-update.js'
import { netState as net } from '../lib/network.js'
import { soundEnabled, setSoundEnabled } from '../lib/prefs.js'
import { playTap } from '../lib/sound.js'
import { isIOS, isStandalone, requestInstall, INSTALL_COPY } from '../lib/install.js'

const soundOn = ref(soundEnabled())

// 关闭关于面板并打开网络诊断。
function network() {
  closeModal()
  showNetworkDetails()
}

// 关闭关于面板并打开版本日志。
function changelog() {
  closeModal()
  showChangelog()
}

// 关闭关于面板并打开应用更新设置。
function appUpdate() {
  closeModal()
  showAppUpdate()
}

// 关闭关于面板并启动安装到主屏流程。
function installApp() {
  closeModal()
  requestInstall()
}

// 关闭关于面板并打开许可证说明。
function license() {
  closeModal()
  showLicense()
}

// 切换界面提示音并保存偏好。
function toggleSound() {
  const next = !soundOn.value
  setSoundEnabled(next)
  soundOn.value = soundEnabled()
  if (next) playTap()
}
</script>
