// 核心类
export { TrackingCollector } from './core/collector';
export { TrackingManager } from './core/manager';
export { AutoTracker } from './core/auto-tracker';

// 监听器
export { ExposureListener } from './listeners/exposure';
export { ClickListener } from './listeners/click';
export { HoverListener } from './listeners/hover';
export { MediaListener } from './listeners/media';

// Vue 2.7 Composition API (Plugin方式)
export {
  TrackingPlugin,
  useTracking,
  useTrackingEvents,
  useManualTracking,
  useTrackingConfig,
  useTrackingDebug,
  createTrackingManager
} from './vue-plugin';

// Vue 2.7 Mixin方式
export {
  TrackingMixin,
  createTrackingMixin,
  destroyTrackingManager,
  getTrackingManager,
  cleanupAllTrackingManagers
} from './vue-mixin';

// 类型定义
export * from './types';

// 配置
export { DEFAULT_AUTO_TRACK_RULES, mergeAutoTrackRules } from './configs/auto-track-rules';

// 工具函数
export * from './utils';

// 默认导出插件
export { default } from './vue-plugin';
