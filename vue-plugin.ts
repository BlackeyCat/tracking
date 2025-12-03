import type Vue from 'vue';
import type { VueConstructor, PluginObject } from 'vue';
import { ref, onMounted, onBeforeUnmount, computed, type Ref } from '@vue/composition-api';
import { TrackingManager } from './core/manager';
import type { TrackingConfig, BusinessParams, TrackingEvent } from './types';

// Vue 2.7 插件配置接口
export interface TrackingPluginOptions {
  config?: Partial<TrackingConfig>;
  businessParams?: Partial<BusinessParams>;
}

// 全局追踪管理器实例
let globalTrackingManager: TrackingManager | null = null;

/**
 * Vue 2.7 埋点插件 (仅支持 Composition API)
 */
export const TrackingPlugin: PluginObject<TrackingPluginOptions> = {
  install(Vue: VueConstructor, options: TrackingPluginOptions = {}) {
    // 创建全局追踪管理器实例
    globalTrackingManager = new TrackingManager(
      options.config,
      options.businessParams
    );

    // 在应用挂载完成后自动初始化
    Vue.mixin({
      mounted(this: Vue) {
        // 确保只在根组件初始化一次
        const manager = globalTrackingManager;
        if (this === this.$root && manager) {
          this.$nextTick(() => {
            manager.init();
          });
        }
      },
      beforeDestroy(this: Vue) {
        // 在根组件销毁时清理
        if (this === this.$root && globalTrackingManager) {
          globalTrackingManager.finalize();
        }
      }
    });

    console.log(
      '%c[TrackingPlugin] 全局埋点插件已安装,localStorage.setItem("tracking-debug",true)查看调试信息',
      'background:#2ecc71;color:#fff;padding:2px 6px;border-radius:4px'
    );
  }
};

/**
 * 获取追踪管理器实例
 */
export function useTracking(): TrackingManager {
  if (!globalTrackingManager) {
    throw new Error('TrackingPlugin not installed. Please install the plugin first.');
  }
  return globalTrackingManager;
}

/**
 * 监听埋点事件
 */
export function useTrackingEvents(): {
  events: Ref<TrackingEvent[]>;
  submit: () => Promise<void>;
  clear: () => void;
  finalize: () => void;
} {
  const trackingManager = useTracking();
  const events = ref<TrackingEvent[]>([]);

  // 定期更新事件列表（仅在调试模式下）
  let updateTimer: number | null = null;

  onMounted(() => {
    if (localStorage.getItem('tracking-debug') === 'true') {
      updateTimer = window.setInterval(() => {
        events.value = trackingManager.getEvents();
      }, 1000);
    }
  });

  onBeforeUnmount(() => {
    if (updateTimer) {
      clearInterval(updateTimer);
    }
  });

  const submit = async () => {
    await trackingManager.submit();
    events.value = [];
  };

  const clear = () => {
    trackingManager.getCollector().clearEvents();
    events.value = [];
  };

  const finalize = () => {
    trackingManager.finalize();
  };

  return {
    events,
    submit,
    clear,
    finalize
  };
}

/**
 * 手动埋点
 */
export function useManualTracking() {
  const trackingManager = useTracking();

  const track = (eventData: Partial<TrackingEvent>) => {
    trackingManager.getCollector().collect(eventData);
  };

  return {
    track
  };
}

/**
 * 追踪配置管理
 */
export function useTrackingConfig() {
  const trackingManager = useTracking();

  const updateConfig = (config: Partial<TrackingConfig>) => {
    trackingManager.updateConfig(config);
  };

  const updateBusinessParams = (params: Partial<BusinessParams>) => {
    trackingManager.updateBusinessParams(params);
  };

  const clearExposureCache = () => {
    trackingManager.clearExposureCache();
  };

  const setDebugMode = (enabled: boolean) => {
    localStorage.setItem('tracking-debug', enabled ? 'true' : 'false');
    updateConfig({ debug: enabled });
  };

  return {
    updateConfig,
    updateBusinessParams,
    clearExposureCache,
    setDebugMode
  };
}

/**
 * 埋点调试状态管理
 */
export function useTrackingDebug() {
  const { events } = useTrackingEvents();
  const { setDebugMode } = useTrackingConfig();

  const debugMode = ref(localStorage.getItem('tracking-debug') === 'true');

  const latestEvent = computed(() => {
    return events.value.length > 0
      ? events.value[events.value.length - 1]
      : null;
  });

  const eventCount = computed(() => {
    return events.value.length;
  });

  const recentEvents = computed(() => {
    return events.value.slice(-10).reverse();
  });

  const toggleDebug = () => {
    debugMode.value = !debugMode.value;
    setDebugMode(debugMode.value);
  };

  return {
    debugMode,
    latestEvent,
    eventCount,
    recentEvents,
    toggleDebug
  };
}

/**
 * 手动创建追踪管理器（不使用插件时）
 */
export function createTrackingManager(
  config?: Partial<TrackingConfig>,
  businessParams?: Partial<BusinessParams>
): TrackingManager {
  return new TrackingManager(config, businessParams);
}

export default TrackingPlugin;
