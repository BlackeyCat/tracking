import Vue from 'vue';
import { TrackingManager } from './core/manager';
import type { TrackingConfig, BusinessParams, TrackingEvent } from './types';
import { SubmitType } from './types';

// 扩展 Vue 实例类型
declare module 'vue' {
  interface Vue {
    // 当前组件缓存的埋点事件列表（仅调试模式下用来展示）
    trackingEvents: TrackingEvent[];
    // 是否处于埋点调试模式
    trackingDebugMode: boolean;
    // 用于轮询最新事件的定时器引用
    trackingUpdateTimer: number | null;

    // 最近一次产生的埋点事件
    latestTrackingEvent: TrackingEvent | null;
    // 已缓存的埋点事件数量
    trackingEventCount: number;
    // 最近10条埋点事件（倒序）
    recentTrackingEvents: TrackingEvent[];
    // 当前组件绑定的 TrackingManager 实例
    trackingManager: TrackingManager;

    // 手动初始化追踪管理器
    $initTracking(): Promise<void>;
    // 手动记录一次埋点事件
    $track(eventData: Partial<TrackingEvent>): void;
    // 主动提交已收集的埋点数据
    $submitTracking(options?: { type?: SubmitType | string }): Promise<void>;
    // 清空当前组件缓存的埋点事件
    $clearTrackingEvents(): void;
    // 结束当前追踪会话
    $finalizeTracking(): void;
    // 更新追踪配置
    $updateTrackingConfig(newConfig: Partial<TrackingConfig>): void;
    // 更新业务维度参数
    $updateTrackingBusinessParams(newParams: Partial<BusinessParams>): void;
    // 清除曝光去重缓存
    $clearTrackingExposureCache(): void;
    // 直接设置调试模式开关
    $setTrackingDebugMode(enabled: boolean): void;
    // 自动绑定并收集埋点事件
    $autoTrack(options?: any): Promise<any>;
    // 获取当前追踪状态快照
    $getTrackingStatus(): any;
    // 启动调试模式下的事件刷新定时器
    startTrackingEventUpdates(): void;
    // 停止事件刷新定时器
    stopTrackingEventUpdates(): void;
    // 在调试模式输出前缀化日志
    $trackingLog(message: string, ...args: any[]): void;
  }
}

// Mixin配置接口
export interface TrackingMixinOptions {
  config?: Partial<TrackingConfig>;
  businessParams?: Partial<BusinessParams>;
  autoInit?: boolean; // 是否自动初始化，默认true
  instanceName?: string; // 实例名称，用于多实例场景
}

// 全局追踪管理器实例映射
const globalTrackingManagers = new Map<string, TrackingManager>();

/**
 * Vue 2.7 埋点Mixin
 * 支持在组件中直接使用埋点功能
 */
export function createTrackingMixin(options: TrackingMixinOptions = {}) {
  const {
    config = {},
    businessParams = {},
    autoInit = true,
    instanceName = 'default'
  } = options;

  return Vue.extend({
    data() {
      return {
        // 埋点事件列表（仅调试模式下更新）
        trackingEvents: [] as TrackingEvent[],
        // 调试模式状态
        trackingDebugMode: localStorage.getItem('tracking-debug') === 'true',
        // 更新定时器
        trackingUpdateTimer: null as number | null
      };
    },

    computed: {
      // 最新的埋点事件
      latestTrackingEvent(): TrackingEvent | null {
        return this.trackingEvents.length > 0
          ? this.trackingEvents[this.trackingEvents.length - 1]
          : null;
      },

      // 埋点事件数量
      trackingEventCount(): number {
        return this.trackingEvents.length;
      },

      // 最近的10个事件（倒序）
      recentTrackingEvents(): TrackingEvent[] {
        return this.trackingEvents.slice(-10).reverse();
      },

      // 追踪管理器实例
      trackingManager(): TrackingManager {
        const manager = globalTrackingManagers.get(instanceName);
        if (!manager) {
          throw new Error(`TrackingManager instance '${instanceName}' not found. Please ensure the mixin is properly initialized.`);
        }
        return manager;
      }
    },

    created() {
      // 创建或获取追踪管理器实例
      if (!globalTrackingManagers.has(instanceName)) {
        const manager = new TrackingManager(config, businessParams);
        globalTrackingManagers.set(instanceName, manager);

        console.log(
          `%c[TrackingMixin] 埋点Mixin已创建实例 '${instanceName}',localStorage.setItem("tracking-debug",true)查看调试信息`,
          'background:#3498db;color:#fff;padding:2px 6px;border-radius:4px'
        );
      }
    },

    async mounted() {
      // 自动初始化（如果启用）
      if (autoInit) {
        try {
          await this.trackingManager.init();
          this.$trackingLog('TrackingManager initialized successfully');
        } catch (error) {
          console.error('[TrackingMixin] Failed to initialize TrackingManager:', error);
        }
      }

      // 启动调试模式的事件更新（如果启用）
      if (this.trackingDebugMode) {
        this.startTrackingEventUpdates();
      }
    },

    beforeDestroy() {
      // 停止事件更新定时器
      if (this.trackingUpdateTimer) {
        clearInterval(this.trackingUpdateTimer);
        this.trackingUpdateTimer = null;
      }

      // 如果是最后一个使用该实例的组件，则清理管理器
      // 注意：这里简化处理，实际使用中可能需要引用计数
      if (globalTrackingManagers.has(instanceName)) {
        const manager = globalTrackingManagers.get(instanceName);
        if (manager) {
          manager.finalize();
        }
      }
    },

    methods: {
      /**
       * 手动初始化追踪管理器
       */
      async $initTracking(): Promise<void> {
        try {
          await this.trackingManager.init();
          this.$trackingLog('TrackingManager manually initialized');
        } catch (error) {
          console.error('[TrackingMixin] Failed to manually initialize TrackingManager:', error);
          throw error;
        }
      },

      /**
       * 手动埋点
       * @param eventData 事件数据
       */
      $track(eventData: Partial<TrackingEvent>): void {
        try {
          this.trackingManager.getCollector().collect(eventData);
          this.$trackingLog('Manual tracking event collected:', eventData);
        } catch (error) {
          console.error('[TrackingMixin] Failed to collect tracking event:', error);
        }
      },

      /**
       * 提交埋点数据
       * @param options 提交选项，包含type字段指定提交类型
       */
      async $submitTracking(options?: { type?: SubmitType | string }): Promise<void> {
        try {
          let submitType: SubmitType | undefined;

          // 处理传入的type参数
          if (options?.type) {
            if (options.type === SubmitType.NOT_SUBMIT) {
              submitType = SubmitType.NOT_SUBMIT;
            } else if (options.type === SubmitType.NORMAL) {
              submitType = SubmitType.NORMAL;
            }
          }

          await this.trackingManager.submit(submitType);
          this.trackingEvents = [];

          const modeText = submitType === SubmitType.NOT_SUBMIT ? '(仅控制台输出)' : '';
          this.$trackingLog(`Tracking data submitted successfully ${modeText}`);
        } catch (error) {
          console.error('[TrackingMixin] Failed to submit tracking data:', error);
          throw error;
        }
      },

      /**
       * 清除埋点事件
       */
      $clearTrackingEvents(): void {
        try {
          this.trackingManager.getCollector().clearEvents();
          this.trackingEvents = [];
          this.$trackingLog('Tracking events cleared');
        } catch (error) {
          console.error('[TrackingMixin] Failed to clear tracking events:', error);
        }
      },

      /**
       * 完成当前会话
       */
      $finalizeTracking(): void {
        try {
          this.trackingManager.finalize();
          this.$trackingLog('Tracking session finalized');
        } catch (error) {
          console.error('[TrackingMixin] Failed to finalize tracking:', error);
        }
      },

      /**
       * 更新追踪配置
       * @param newConfig 新配置
       */
      $updateTrackingConfig(newConfig: Partial<TrackingConfig>): void {
        try {
          this.trackingManager.updateConfig(newConfig);
          this.$trackingLog('Tracking config updated:', newConfig);
        } catch (error) {
          console.error('[TrackingMixin] Failed to update tracking config:', error);
        }
      },

      /**
       * 更新业务参数
       * @param newParams 新业务参数
       */
      $updateTrackingBusinessParams(newParams: Partial<BusinessParams>): void {
        try {
          this.trackingManager.updateBusinessParams(newParams);
          this.$trackingLog('Tracking business params updated:', newParams);
        } catch (error) {
          console.error('[TrackingMixin] Failed to update business params:', error);
        }
      },

      /**
       * 清除曝光缓存
       */
      $clearTrackingExposureCache(): void {
        try {
          this.trackingManager.clearExposureCache();
          this.$trackingLog('Tracking exposure cache cleared');
        } catch (error) {
          console.error('[TrackingMixin] Failed to clear exposure cache:', error);
        }
      },

      /**
       * 设置调试模式
       * @param enabled 是否启用
       */
      $setTrackingDebugMode(enabled: boolean): void {
        this.trackingDebugMode = enabled;
        localStorage.setItem('tracking-debug', enabled ? 'true' : 'false');

        this.$updateTrackingConfig({ debug: enabled });

        if (enabled) {
          this.startTrackingEventUpdates();
        } else {
          this.stopTrackingEventUpdates();
        }

        this.$trackingLog(`Debug mode ${enabled ? 'enabled' : 'disabled'}`);
      },

      /**
       * 执行自动绑定
       * @param options 自动绑定选项
       */
      async $autoTrack(options: any = {}): Promise<any> {
        try {
          const result = await this.trackingManager.autoTrack(options);
          this.$trackingLog('Auto tracking completed:', result);
          return result;
        } catch (error) {
          console.error('[TrackingMixin] Failed to execute auto tracking:', error);
          throw error;
        }
      },

      /**
       * 获取当前追踪状态
       */
      $getTrackingStatus(): any {
        try {
          return {
            eventCount: this.trackingEventCount,
            debugMode: this.trackingDebugMode,
            managerStatus: this.trackingManager.getDebugStatus(),
            latestEvent: this.latestTrackingEvent
          };
        } catch (error) {
          console.error('[TrackingMixin] Failed to get tracking status:', error);
          return null;
        }
      },

      /**
       * 启动事件更新定时器
       */
      startTrackingEventUpdates(): void {
        if (this.trackingUpdateTimer) {
          clearInterval(this.trackingUpdateTimer);
        }

        this.trackingUpdateTimer = window.setInterval(() => {
          try {
            this.trackingEvents = this.trackingManager.getEvents();
          } catch (error) {
            // 静默处理错误，避免影响正常功能
          }
        }, 1000);
      },

      /**
       * 停止事件更新定时器
       */
      stopTrackingEventUpdates(): void {
        if (this.trackingUpdateTimer) {
          clearInterval(this.trackingUpdateTimer);
          this.trackingUpdateTimer = null;
        }
      },

      /**
       * 调试日志输出
       * @param message 消息
       * @param args 参数
       */
      $trackingLog(message: string, ...args: any[]): void {
        if (this.trackingDebugMode) {
          console.log(`[TrackingMixin:${instanceName}] ${message}`, ...args);
        }
      }
    }
  });
}

/**
 * 默认的追踪Mixin（使用默认配置）
 */
export const TrackingMixin = createTrackingMixin();

/**
 * 销毁指定的追踪管理器实例
 * @param instanceName 实例名称
 */
export function destroyTrackingManager(instanceName: string = 'default'): void {
  const manager = globalTrackingManagers.get(instanceName);
  if (manager) {
    manager.destroy();
    globalTrackingManagers.delete(instanceName);
    console.log(`[TrackingMixin] TrackingManager instance '${instanceName}' destroyed`);
  }
}

/**
 * 获取指定的追踪管理器实例
 * @param instanceName 实例名称
 */
export function getTrackingManager(instanceName: string = 'default'): TrackingManager | null {
  return globalTrackingManagers.get(instanceName) || null;
}

/**
 * 清理所有追踪管理器实例
 */
export function cleanupAllTrackingManagers(): void {
  globalTrackingManagers.forEach((manager, instanceName) => {
    manager.destroy();
    console.log(`[TrackingMixin] TrackingManager instance '${instanceName}' destroyed during cleanup`);
  });
  globalTrackingManagers.clear();
}

// 审核通用埋点Mixin
export const generalAuditTrackingMixin = createTrackingMixin({
  config: {
    enabled: true,
    debug: false,
    hoverThreshold: 200,
    exposureThreshold: 0.7,
    autoTrack: {
      scope: 'body' // 为什么是body：因为有些弹层是直接append到body上的
    }
  },
  businessParams: {
    getQueueId: () => '',
    getAuditTaskId: () => '',
    getAuditor: () => ''
  },
  autoInit: true,
  instanceName: 'generalAudit'
});


export default generalAuditTrackingMixin;
