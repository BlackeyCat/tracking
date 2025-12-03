import { TrackingCollector } from './collector';
import { ExposureListener } from '../listeners/exposure';
import { ClickListener } from '../listeners/click';
import { HoverListener } from '../listeners/hover';
import { MediaListener } from '../listeners/media';
import { AutoTracker } from './auto-tracker';
import type { TrackingConfig, BusinessParams , SubmitType } from '../types';
import type { AutoTrackOptions, AutoTrackResult, AutoTrackRule } from '../types/auto-track';

/**
 * 追踪管理器 - 整合所有监听器的主类
 */
export class TrackingManager {
  private collector: TrackingCollector;

  private exposureListener: ExposureListener;

  private clickListener: ClickListener;

  private hoverListener: HoverListener;

  private mediaListener: MediaListener;

  private autoTracker: AutoTracker;

  private observer?: MutationObserver;

  private trackedElements = new Set<Element>(); // 跟踪所有已绑定监听器的元素

  private isInitialized = false;

  private autoTrackEnabled = false;

  private autoTrackConfig!: AutoTrackOptions;

  // 新增：延迟处理机制相关属性
  private pendingElements = new Set<Element>(); // 待处理的元素集合

  private processingTimer?: ReturnType<typeof setTimeout>; // 延迟处理定时器

  private processingDelay: number = 10; // 延迟处理时间（毫秒）

  private enableBatchProcessing: boolean = true; // 是否启用批量处理

  constructor(
    config: Partial<TrackingConfig> = {},
    businessParams?: Partial<BusinessParams>
  ) {
    // 初始化收集器
    this.collector = new TrackingCollector(config, businessParams);

    // 初始化各种监听器
    this.exposureListener = new ExposureListener(this.collector);
    this.clickListener = new ClickListener(this.collector);
    this.hoverListener = new HoverListener(this.collector);
    this.mediaListener = new MediaListener(this.collector);

    // 处理自动绑定配置
    this.setupAutoTrackConfig(config.autoTrack);

    // 初始化自动追踪器
    this.autoTracker = new AutoTracker();
  }

  /**
   * 统一的元素处理方法：先自动绑定，后监听器绑定
   */
  private async processElementUnified(element: Element): Promise<void> {
    try {
      // 第一步：执行自动绑定
      if (this.autoTrackEnabled) {
        this.autoTracker.bindElement(element);
      }

      // 第二步：等待一个微任务周期，确保DOM属性更新完成
      await new Promise(resolve => setTimeout(resolve, 0));

      // 第三步：处理监听器绑定
      this.processElementsForTracking(element);
    } catch (error) {
      this.log('Error in unified element processing:', error, element);
    }
  }

  /**
   * 批量处理待处理的元素
   */
  private async processPendingElements(): Promise<void> {
    if (this.pendingElements.size === 0) {
      return;
    }

    const elementsToProcess = Array.from(this.pendingElements);
    this.pendingElements.clear();

    // 批量处理所有元素
    const processingTasks = elementsToProcess
      .map(element => {
        if (document.contains(element)) {
          return this.processElementUnified(element);
        }
        return null;
      })
      .filter((task): task is Promise<void> => task !== null);

    await Promise.all(processingTasks);
  }

  /**
   * 调度延迟处理
   */
  private scheduleElementProcessing(): void {
    if (!this.enableBatchProcessing) {
      // 如果不启用批量处理，立即处理
      this.processPendingElements().catch(error => {
        this.log('Error in immediate processing:', error);
      });
      return;
    }

    // 清除已有的定时器
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
    }

    // 设置新的延迟处理
    this.processingTimer = setTimeout(() => {
      this.processingTimer = undefined;
      this.processPendingElements().catch(error => {
        this.log('Error in scheduled processing:', error);
      });
    }, this.processingDelay);
  }

  private processElementsForTracking(element: Element): void {
    // 检查自身是否有埋点配置且未被追踪
    if (element.hasAttribute('data-track-type') && !this.trackedElements.has(element)) {
      this.attachListeners(element);
    }

    // 检查子元素是否有埋点配置且未被追踪（包括 shadow-root 内的元素）
    const trackingElements = this.findAllTrackingElements(element);

    trackingElements.forEach(trackingElement => {
      if (!this.trackedElements.has(trackingElement)) {
        this.attachListeners(trackingElement);
      }
    });
  }

  /**
   * 清理元素及其子元素的追踪监听器
   */
  private cleanupElementsTracking(element: Element): void {
    // 清理自身的监听器
    if (this.trackedElements.has(element)) {
      this.detachListeners(element);
    }

    // 清理子元素的监听器（包括 shadow-root 内的元素）
    const trackingElements = this.findAllTrackingElements(element);
    trackingElements.forEach(trackingElement => {
      if (this.trackedElements.has(trackingElement)) {
        this.detachListeners(trackingElement);
      }
    });
  }

  /**
   * 初始化追踪系统
   */
  async init(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // 扫描现有元素
    this.scanExistingElements();

    // 监听DOM变化
    this.startDOMObserver();

    // 监听页面卸载
    this.setupPageUnloadHandler();

    this.isInitialized = true;

    // 作为初始化的最后一步，启用自动绑定
    await this.initAutoTrack();
  }

  /**
   * 扫描现有的埋点元素
   */
  private scanExistingElements(): void {
    const elements = this.findAllTrackingElements(document.body);

    elements.forEach(element => {
      this.attachListeners(element);
    });
  }

  /**
   * 处理自动绑定配置
   */
  private setupAutoTrackConfig(autoTrackConfig?: boolean | AutoTrackOptions): void {
    // 默认配置
    const defaultConfig: AutoTrackOptions = {
      scope: 'body',
      debounceDelay: 200,
      skipExisting: true,
      enableDebounce: true,
      processingDelay: 10,
      enableBatchProcessing: true
    };

    if (autoTrackConfig === false) {
      // 显式禁用自动绑定
      this.autoTrackEnabled = false;
      this.autoTrackConfig = defaultConfig;
    } else if (autoTrackConfig === true || autoTrackConfig === undefined) {
      // 启用自动绑定，使用默认配置
      this.autoTrackEnabled = true;
      this.autoTrackConfig = defaultConfig;
    } else {
      // 启用自动绑定，使用自定义配置
      this.autoTrackEnabled = true;
      this.autoTrackConfig = { ...defaultConfig, ...autoTrackConfig };
    }

    // 应用配置到实例属性
    this.processingDelay = this.autoTrackConfig.processingDelay || 10;
    this.enableBatchProcessing = this.autoTrackConfig.enableBatchProcessing !== false;
  }

  /**
   * 初始化自动绑定功能
   */
  private async initAutoTrack(): Promise<void> {
    if (!this.autoTrackEnabled) {
      return;
    }

    try {
      // 应用自定义规则（如果有）
      if (this.autoTrackConfig.customRules) {
        this.autoTracker.updateRules(this.autoTrackConfig.customRules);
      }

      // 执行初始扫描
      await this.autoTracker.debouncedScan(this.autoTrackConfig);

      // 设置为启用状态，用于DOM监听
      this.autoTrackEnabled = true;

    } catch (error: any) {
      this.log('AutoTrack initialization failed:', error);
      throw new Error(`AutoTrack initialization failed: ${error.message}`);
    }
  }

  /**
   * 启动DOM变化监听器
   */
  private startDOMObserver(): void {
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach(mutation => {
        // 处理新增节点
        mutation.addedNodes.forEach(node => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node as Element;

            // 将元素添加到待处理队列
            this.pendingElements.add(element);

            // 调度延迟处理
            this.scheduleElementProcessing();
          }
        });

        // 处理移除节点
        mutation.removedNodes.forEach(node => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node as Element;

            // 从待处理队列中移除（如果存在）
            this.pendingElements.delete(element);

            // 处理自身和子元素的监听器清理
            this.cleanupElementsTracking(element);
          }
        });
      });
    });

    // 根据autoTrack配置确定监听范围
    const observerTarget = this.getObserverTarget();

    this.observer.observe(observerTarget, {
      childList: true,
      subtree: true
    });

    this.log('DOM observer started, target:', observerTarget, 'scope:', this.autoTrackConfig?.scope);
  }

  /**
   * 获取DOM监听器的目标元素
   */
  private getObserverTarget(): Element {
    // 如果自动绑定未启用，则监听整个body（保持原有行为）
    if (!this.autoTrackEnabled || !this.autoTrackConfig?.scope) {
      return document.body;
    }

    const scope = this.autoTrackConfig.scope;

    // 如果scope是body，直接返回
    if (scope === 'body') {
      return document.body;
    }

    // 尝试查找scope对应的元素
    const targetElement = document.querySelector(scope);

    if (targetElement) {
      return targetElement;
    } else {
      // 如果找不到目标元素，回退到body并记录警告
      this.log('Warning: Observer target not found, falling back to body. Scope:', scope);
      return document.body;
    }
  }

  /**
   * 动态调整DOM监听范围（供外部调用）
   * @param newScope 新的监听范围
   */
  updateObserverScope(newScope: string): void {
    if (!this.isInitialized) {
      return;
    }

    // 更新配置
    this.autoTrackConfig.scope = newScope;

    // 重新启动监听器
    this.restartDOMObserver();
  }

  /**
   * 为元素附加相应的监听器
   */
  private attachListeners(element: Element): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    // 检查是否已经绑定过，避免重复绑定
    if (this.trackedElements.has(element)) {
      return;
    }

    // 曝光监听
    this.exposureListener.observe(element);

    // 点击监听
    this.clickListener.attachTo(element);

    // 悬停监听
    this.hoverListener.attachTo(element);

    // 媒体播放监听
    if (element instanceof HTMLMediaElement) {
      this.mediaListener.attachTo(element);
    }

    // 记录已跟踪的元素
    this.trackedElements.add(element);
  }

  /**
   * 移除元素的所有监听器
   */
  private detachListeners(element: Element): void {
    if (!this.trackedElements.has(element)) {
      return;
    }

    // 移除曝光监听
    this.exposureListener.unobserve(element);

    // 移除点击监听
    this.clickListener.detachFrom(element);

    // 移除悬停监听
    this.hoverListener.detachFrom(element);

    // 移除媒体播放监听
    if (element instanceof HTMLMediaElement) {
      this.mediaListener.detachFrom(element);
    }

    // 从跟踪列表中移除
    this.trackedElements.delete(element);
  }

  /**
   * 设置页面卸载处理
   */
  private setupPageUnloadHandler(): void {
    window.addEventListener('beforeunload', () => {
      this.finalize();
    });

    // 处理单页应用的路由变化
    window.addEventListener('popstate', () => {
      this.finalize();
    });
  }

  /**
   * 手动提交埋点数据
   * @param submitType 提交类型，如果不传则使用配置中的默认值
   */
  async submit(submitType?: SubmitType): Promise<void> {
    // 在提交之前先完成当前会话
    this.finalize();

    await this.collector.submit(submitType);
    // 提交后可选择性清理一些状态
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<TrackingConfig>): void {
    this.collector.updateConfig(config);
  }

  /**
   * 更新业务参数获取函数
   */
  updateBusinessParams(params: Partial<BusinessParams>): void {
    this.collector.updateBusinessParams(params);
  }

  /**
   * 清除曝光缓存（新审核单时调用）
   */
  clearExposureCache(): void {
    this.collector.clearExposureCache();
  }

  /**
   * 获取当前事件队列
   */
  getEvents() {
    return this.collector.getEvents();
  }

  /**
   * 完成当前会话（页面切换或提交时调用）
   */
  finalize(): void {
    // 完成所有媒体播放记录
    this.mediaListener.finalizePlaying();
  }

  /**
   * 清理所有引用和状态（提交后或页面切换时调用）
   */
  clearReferences(): void {
    // 清理延迟处理机制
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
      this.processingTimer = undefined;
    }
    this.pendingElements.clear();

    // 清理所有已跟踪元素的监听器
    const elementsToDetach = Array.from(this.trackedElements);
    elementsToDetach.forEach(element => {
      this.detachListeners(element);
    });

    // 清理各监听器的状态
    this.hoverListener.cleanup();
    this.mediaListener.cleanup();
    this.exposureListener.disconnect();
  }

  /**
   * 销毁追踪管理器
   */
  destroy(): void {
    // 清理所有监听器和引用
    this.clearReferences();

    // 停止DOM监听
    if (this.observer) {
      this.observer.disconnect();
    }

    // 清理自动追踪器
    this.autoTracker.cleanup();

    // 清空跟踪元素集合
    this.trackedElements.clear();

    // 重置状态
    this.autoTrackEnabled = false;
    this.isInitialized = false;
  }

  /**
   * 获取收集器实例（用于高级用法）
   */
  getCollector(): TrackingCollector {
    return this.collector;
  }

  /**
   * 获取当前跟踪的元素数量（调试用）
   */
  getTrackedElementsCount(): number {
    return this.trackedElements.size;
  }

  /**
   * 自动绑定埋点到指定范围的元素
   * @param options 自动绑定配置选项（会与默认配置合并）
   * @returns 扫描结果统计
   */
  autoTrack(options: AutoTrackOptions = {}): Promise<AutoTrackResult> {
    if (!this.isInitialized) {
      throw new Error('TrackingManager must be initialized before calling autoTrack');
    }

    // 合并配置：传入的 options 会覆盖默认配置
    const mergedOptions = { ...this.autoTrackConfig, ...options };

    // 启用自动绑定模式，用于 DOM 监听
    this.autoTrackEnabled = true;

    // 执行防抖扫描
    return this.autoTracker.debouncedScan(mergedOptions);
  }

  /**
   * 更新自动绑定规则
   * @param customRules 自定义规则列表
   */
  updateAutoTrackRules(customRules: AutoTrackRule[]): void {
    this.autoTracker.updateRules(customRules);
    // 同步更新配置
    this.autoTrackConfig.customRules = customRules;
  }

  /**
   * 更新自动绑定配置
   * @param config 新的配置选项
   */
  updateAutoTrackConfig(config: Partial<AutoTrackOptions>): void {
    const oldScope = this.autoTrackConfig.scope;
    this.autoTrackConfig = { ...this.autoTrackConfig, ...config };

    // 更新实例属性
    if (config.processingDelay !== undefined) {
      this.processingDelay = config.processingDelay;
    }
    if (config.enableBatchProcessing !== undefined) {
      this.enableBatchProcessing = config.enableBatchProcessing;
    }

    // 如果scope发生变化且系统已初始化，需要重新设置DOM监听器
    const newScope = this.autoTrackConfig.scope;
    if (this.isInitialized && oldScope !== newScope) {
      this.restartDOMObserver();
    }
  }

  /**
   * 重新启动DOM监听器（当监听范围发生变化时）
   */
  private restartDOMObserver(): void {
    // 停止当前的监听器
    if (this.observer) {
      this.observer.disconnect();
    }

    // 重新启动监听器
    this.startDOMObserver();
  }

  /**
   * 获取当前自动绑定配置
   */
  getAutoTrackConfig(): AutoTrackOptions {
    return { ...this.autoTrackConfig };
  }

  /**
   * 禁用自动绑定功能
   */
  disableAutoTrack(): void {
    this.autoTrackEnabled = false;
  }

  /**
   * 启用自动绑定功能
   */
  enableAutoTrack(): void {
    this.autoTrackEnabled = true;
  }

  /**
   * 检查自动绑定是否已启用
   */
  isAutoTrackEnabled(): boolean {
    return this.autoTrackEnabled;
  }

  /**
   * 手动清理孤儿元素（已从DOM中移除但仍被跟踪的元素）
   */
  cleanupOrphanElements(): void {
    const orphans: Element[] = [];

    this.trackedElements.forEach(element => {
      if (!document.contains(element)) {
        orphans.push(element);
      }
    });

    orphans.forEach(element => {
      this.detachListeners(element);
    });

    if (orphans.length > 0) {
      this.log(`Cleaned up ${orphans.length} orphan elements`);
    }
  }

  /**
   * 调试方法：手动测试自动绑定功能
   * @param testElement 要测试的元素，如果不提供则测试整个body
   */
  debugAutoBinding(testElement?: Element): { before: number; after: number; bound: boolean } {
    const element = testElement || document.body;
    const beforeCount = this.trackedElements.size;

    this.log('=== Debug Auto Binding Test ===');
    this.log('Testing element:', element);
    this.log('Tracked elements before:', beforeCount);

    // 执行自动绑定
    const bound = this.autoTracker.bindElement(element);

    // 执行手动处理
    this.processElementsForTracking(element);

    const afterCount = this.trackedElements.size;

    this.log('Auto bind result:', bound);
    this.log('Tracked elements after:', afterCount);
    this.log('=== Debug Auto Binding Test Complete ===');

    return {
      before: beforeCount,
      after: afterCount,
      bound
    };
  }

  /**
   * 调试方法：手动触发延迟处理
   */
  async debugUnifiedProcessing(testElement?: Element): Promise<void> {
    const element = testElement || document.body;

    this.log('=== Debug Unified Processing Test ===');
    this.log('Testing element:', element);

    await this.processElementUnified(element);

    this.log('=== Debug Unified Processing Test Complete ===');
  }

  /**
   * 调试方法：获取当前状态
   */
  getDebugStatus(): {
    trackedElements: number;
    pendingElements: number;
    autoTrackEnabled: boolean;
    isInitialized: boolean;
    hasProcessingTimer: boolean;
  } {
    return {
      trackedElements: this.trackedElements.size,
      pendingElements: this.pendingElements.size,
      autoTrackEnabled: this.autoTrackEnabled,
      isInitialized: this.isInitialized,
      hasProcessingTimer: !!this.processingTimer
    };
  }

  /**
   * 调试方法：强制处理待处理队列
   */
  async forceProcessPending(): Promise<void> {
    this.log('Forcing processing of pending elements');
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
      this.processingTimer = undefined;
    }
    await this.processPendingElements();
  }

  /**
   * 查找所有带有 data-track-type 属性的元素，包括 shadow-root 内的元素
   */
  private findAllTrackingElements(root: Element | Document): Element[] {
    const elements: Element[] = [];

    // 查找普通 DOM 中的元素
    const normalElements = root.querySelectorAll('[data-track-type]');
    elements.push(...Array.from(normalElements));

    // 查找所有具有 shadow-root 的元素
    const allElements = root.querySelectorAll('*');
    allElements.forEach(element => {
      const shadowRoot = (element as HTMLElement).shadowRoot;
      if (shadowRoot) {
        // 在 shadow-root 内查找带有 data-track-type 的元素
        const shadowElements = shadowRoot.querySelectorAll('[data-track-type]');
        elements.push(...Array.from(shadowElements));
      }
    });

    return elements;
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[TrackingManager] ${message}`, ...args);
    }
  }
}
