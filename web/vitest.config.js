import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.js'],
    globals: true,
    setupFiles: ['./vitest.setup.js'],
    // 单进程 fork：避免 WorkBuddy/CI 环境下线程池与文件写入 shim 的偶发冲突。
    pool: 'forks',
    maxWorkers: 1,
    // 测试用例已验证可在同一进程内安全复用；关闭隔离避免每个文件重复启动 jsdom。
    isolate: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // 门槛按当前实测略低设置：防回退，不追求好看的数字。
      thresholds: { statements: 32, branches: 27, functions: 26, lines: 33 },
    },
  },
})
