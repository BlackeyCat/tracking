import type {
  TrackingEvent,
  TrackingConfig,
  BusinessParams,
  ElementTrackingConfig
} from '../types';
import { EventType, SubmitType, TrackingType } from '../types';
import { v4 as uuid } from 'uuid';
import { highlightQueryGet } from '@/pages/tools/chrome-extension/service';
import { logger, EVENT, type SupportTypes } from '@/utils/weblogger';

/**
 * 埋点数据收集器 - 核心类
 */
export class TrackingCollector {
  private eventQueue: TrackingEvent[] = [];

  private config: TrackingConfig;

  private businessParams: BusinessParams;

  private exposureCache = new Set<string>(); // 曝光去重缓存

  private elementConfigs = new WeakMap<Element, ElementTrackingConfig>(); // 缓存解析后的元素配置

  constructor(
    config: Partial<TrackingConfig> = {},
    businessParams?: Partial<BusinessParams>
  ) {
    // 默认配置
    this.config = {
      enabled: true,
      debug: false,
      hoverThreshold: 200,
      exposureThreshold: 1.0, // 完全可见才算曝光
      ...config
    };

    // 默认业务参数获取函数（开发阶段先写死）
    this.businessParams = {
      getPageId: () => (window as any)?._radarMainFlowExtraInfo?.requestId, // 改为获取页面的会话id
      getQueueId: () => 'default-queue-id',
      getAuditTaskId: () => 'default-audit-task-id',
      getAuditor: () => 'default-auditor',
      ...businessParams
    };

    // 从localStorage读取调试模式配置（仅当存在显式设置时覆盖传入配置）
    const storedDebug = localStorage.getItem('tracking-debug');
    if (storedDebug !== null) {
      this.config.debug = storedDebug === 'true';
    }

    this.log('TrackingCollector initialized', this.config);
  }

  /**
   * 收集埋点事件
   */
  collect(eventData: Partial<TrackingEvent>): void {
    if (!this.config.enabled) {
      return;
    }

    const { trackingType, eventType } = eventData;
    if (!trackingType || !eventType) {
      return;
    }

    // 构建完整的事件数据（不包含业务字段，业务数据将在提交时统一添加）
    const event: TrackingEvent = {
      eventId: this.generateEventId(),
      eventName: this.generateEventName(trackingType, eventType),
      operationTime: Date.now(),
      trackingType,
      eventType,
      ...eventData
    };

    // 曝光事件去重检查
    if (event.eventType === EventType.EXPOSURE) {
      const cacheKey = this.generateExposureCacheKey(event);
      if (this.exposureCache.has(cacheKey)) {
        return;
      }
      this.exposureCache.add(cacheKey);
    }

    // 添加到队列
    this.eventQueue.push(event);
    this.log('Event collected:', event);
    this.log('Event queue:', this.eventQueue);
  }

  /**
   * 解析DOM元素的埋点配置（带缓存）
   */
  parseElementConfig(element: Element): ElementTrackingConfig | null {
    // 先从缓存中查找
    const cachedConfig = this.elementConfigs.get(element);
    if (cachedConfig) {
      return cachedConfig;
    }

    const typeAttr = element.getAttribute('data-track-type');
    const eventsAttr = element.getAttribute('data-track-events');

    if (!typeAttr || !eventsAttr) {
      return null;
    }

    try {
      const config: ElementTrackingConfig = {
        type: typeAttr as TrackingType,
        events: eventsAttr.split(',').map(e => e.trim() as EventType),
        resource: element.getAttribute('data-track-resource') || undefined
      };

      // 解析额外参数
      const extraAttr = element.getAttribute('data-track-extra');
      if (extraAttr) {
        try {
          config.extra = JSON.parse(extraAttr);
        } catch (error) {
          // 解析失败时静默跳过
        }
      }

      // 缓存配置以避免重复解析
      this.elementConfigs.set(element, config);

      return config;
    } catch (error) {
      return null;
    }
  }

  /**
   * 清除元素配置缓存（元素被移除时调用）
   */
  clearElementConfig(element: Element): void {
    this.elementConfigs.delete(element);
  }

  /**
   * 获取所有待上报事件
   */
  getEvents(): TrackingEvent[] {
    return [...this.eventQueue];
  }

  /**
   * 清空事件队列
   */
  clearEvents(): void {
    this.eventQueue = [];
  }

  /**
   * 清空曝光缓存（新审核单时调用）
   */
  clearExposureCache(): void {
    this.exposureCache.clear();
  }

  /**
   * 清空所有缓存（页面切换或重新初始化时调用）
   */
  clearAllCaches(): void {
    this.clearExposureCache();
    // elementConfigs 是 WeakMap，会自动清理
  }

  /**
   * 提交所有埋点数据
   * @param submitType 提交类型，如果不传则使用配置中的默认值
   */
  async submit(submitType?: SubmitType): Promise<void> {
    if (this.eventQueue.length === 0) {
      return;
    }

    const actualSubmitType = submitType || this.config.submitType || SubmitType.NORMAL;

    // 在最终提交前记录一条提交事件
    await this.appendBeforeSubmitEvent(actualSubmitType);

    const events = this.getEvents();

    if (actualSubmitType === SubmitType.NOT_SUBMIT && !this.config.debug) {
      // 只在控制台输出，不调用提交接口
      this.log('埋点数据：=== 埋点数据（仅控制台输出，不提交接口）===');
      this.log('埋点数据：提交时间:', new Date().toISOString());
      this.log('埋点数据：事件总数:', events.length);
      this.log('埋点数据：详细数据:', events);
      this.log('埋点数据：businessParams:', this.businessParams);
      this.log('埋点数据：=== 埋点数据输出结束 ===');

      // 清空事件队列
      this.clearEvents();
      this.clearAllCaches();
      return;
    }

    // 正常提交模式
    this.log('埋点数据：=== 埋点数据提交 ===');
    this.log('埋点数据：提交时间:', new Date().toISOString());
    this.log('埋点数据：事件总数:', events.length);
    this.log('埋点数据：详细数据:', events);
    this.log('埋点数据：businessParams:', this.businessParams);
    // TODO: 这里预留接口，目前只打印日志，后续可以调用实际的提交接口
    this.log('埋点数据：==================');

    // 模拟接口调用
    try {
      await this.sendToServer(events);
      this.clearEvents();
      // 提交后可选择性清理缓存（取决于业务需求）
      this.clearAllCaches();
      this.log('埋点数据：提交成功');
    } catch (error) {
      this.log('埋点数据：提交失败:', error);
    }
  }

  private getLogParams(enrichedEvent: TrackingEvent): { event: SupportTypes; getParams: (event: TrackingEvent) => any } {
    const logPramsMap: Record<string, { event: SupportTypes; getParams: (event: TrackingEvent) => any }> = {
      CLICK: {
        event: EVENT.CLICK,
        getParams: (event: TrackingEvent) => ({
          action: event.eventName,
          type: 'USER_OPERATION',
          params: {
            event: JSON.stringify(event),
          },
        }),
      },
      SHOW: {
        event: EVENT.SHOW,
        getParams: (event: TrackingEvent) => ({
          action: event.eventName,
          params: {
            event: JSON.stringify(event),
          },
        }),
      },
    };

    /*
      上报逻辑：
      1. 如果事件类型为 CLICK，PLAY， SPEEDCHANGE，则上报 CLICK 事件
      2. 其他上报曝光事件
    */
    switch (enrichedEvent.eventType) {
      case EventType.CLICK:
      case EventType.PLAY:
      case EventType.SPEEDCHANGE:
        return logPramsMap.CLICK;
      default:
        return logPramsMap.SHOW;
    }
  }

  private async sendToServer(events: TrackingEvent[]): Promise<void> {
    const businessParams = {
      pageId: this.businessParams.getPageId(),
      queueId: this.businessParams.getQueueId(),
      auditTaskId: this.businessParams.getAuditTaskId(),
      auditor: this.businessParams.getAuditor(),
    };
    const batchEvents: TrackingEvent[] = [];
    for (const event of events) {
      const enrichedEvent: TrackingEvent = {
        ...event,
        ...businessParams
      };
      batchEvents.push(enrichedEvent);
      const logParams = this.getLogParams(enrichedEvent);
      this.log('埋点数据：logParams', logParams.event, logParams.getParams(enrichedEvent));
      logger.send(logParams.event, logParams.getParams(enrichedEvent));
    }
    this.log('埋点数据：实际上报', batchEvents);
    logger.flush();
  }

  /**
   * 在队列末尾追加一次提交事件
   */
  private async appendBeforeSubmitEvent(submitType: SubmitType): Promise<void> {
    // 获取插件状态，提交插件的埋点数据
    // /plugin-api/highlight/query
    const highlightList: {
        status: boolean;
        groupId: number;
        groupName: string;
    }[] = await highlightQueryGet();
    const useHighLightList =  highlightList.filter(i => i.status).map(i => ({
        groupId: i.groupId,
        groupName: i.groupName
    }));
    const wordEvent: TrackingEvent = {
      eventId: this.generateEventId(),
      eventName: this.generateEventName(TrackingType.HIGHLIGHT, EventType.CLICK),
      operationTime: Date.now(),
      trackingType: TrackingType.HIGHLIGHT,
      eventType: EventType.CLICK,
      extra: {
        useHighLight: useHighLightList.length > 0,
        useHighLightList
      }
    }

    const submitEvent: TrackingEvent = {
      eventId: this.generateEventId(),
      eventName: this.generateEventName(TrackingType.SYSTEM, EventType.SUBMIT),
      operationTime: Date.now(),
      trackingType: TrackingType.SYSTEM,
      eventType: EventType.SUBMIT,
      extra: {
        submitType,
        eventCount: this.eventQueue.length
      }
    };
    this.eventQueue.push(...[wordEvent,submitEvent]);
  }

  /**
   * 批量提交并清理（用于页面卸载或任务完成）
   */
  async submitAndCleanup(): Promise<void> {
    await this.submit();
    this.clearAllCaches();
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<TrackingConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * 更新业务参数获取函数
   * 注意：业务参数只在最终提交时使用，不会存储在事件队列中
   */
  updateBusinessParams(params: Partial<BusinessParams>): void {
    // 更新业务参数获取函数
    this.businessParams = { ...this.businessParams, ...params };
    this.log('Updated business params:', params);
  }

  /**
   * 获取当前配置
   */
  getConfig(): TrackingConfig {
    return { ...this.config };
  }

  /**
   * 获取缓存统计信息（调试用）
   */
  getCacheStats(): { exposureCacheSize: number } {
    return {
      exposureCacheSize: this.exposureCache.size
    };
  }

  /**
   * 生成事件ID
   */
  private generateEventId(): string {
    return uuid();
  }

  /**
   * 生成事件名称
   */
  private generateEventName(type: TrackingType, event: EventType): string {
    return `${type}_${event}`;
  }

  /**
   * 生成曝光缓存Key
   */
  private generateExposureCacheKey(event: TrackingEvent): string {
    // 从 businessParams 获取 auditTaskId，而不是从事件中获取
    const auditTaskId = this.businessParams.getAuditTaskId();
    return `${auditTaskId}_${event.trackingType}_${event.resourceUrl || 'no-resource'}`;
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (this.config.debug) {
      console.log(`[TrackingCollector] ${message}`, ...args);
    }
  }
}
