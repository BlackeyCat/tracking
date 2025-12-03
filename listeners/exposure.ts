import type { TrackingCollector } from '../core/collector';
import { EventType, type ExposureState } from '../types';

/**
 * 曝光监听器 - 使用 IntersectionObserver 检测元素曝光
 */
export class ExposureListener {
  private observer: IntersectionObserver;

  private collector: TrackingCollector;

  private exposureStates = new WeakMap<Element, ExposureState>();

  private observedElements = new Set<Element>(); // 跟踪正在观察的元素

  constructor(collector: TrackingCollector) {
    this.collector = collector;

    // 创建 IntersectionObserver，使用全局配置中的曝光阈值
    this.observer = new IntersectionObserver(
      (entries) => this.handleIntersection(entries),
      {
        threshold: this.buildObserverThresholds(),
        rootMargin: '0px'
      }
    );
  }

  /**
   * 开始监听元素曝光
   */
  observe(element: Element): void {
    const config = this.collector.parseElementConfig(element);
    if (!config || !config.events.includes(EventType.EXPOSURE)) {
      return;
    }

    // 检查是否已经在观察
    if (this.observedElements.has(element)) {
      return;
    }

    // 初始化曝光状态
    this.exposureStates.set(element, {
      element,
      exposed: false,
      resourceUrl: config.resource || ''
    });

    this.observer.observe(element);
    this.observedElements.add(element);
  }

  /**
   * 停止监听元素曝光
   */
  unobserve(element: Element): void {
    if (!this.observedElements.has(element)) {
      return;
    }

    this.observer.unobserve(element);
    this.observedElements.delete(element);
    this.exposureStates.delete(element);
  }

  /**
   * 处理交叉状态变化
   */
  private handleIntersection(entries: IntersectionObserverEntry[]): void {
    entries.forEach(entry => {
      const element = entry.target;
      const state = this.exposureStates.get(element);

      if (!state) return;

      // 元素达到配置阈值且之前未曝光
      const exposureThreshold = this.getExposureThreshold();
      if (
        entry.isIntersecting &&
        entry.intersectionRatio >= exposureThreshold &&
        !state.exposed
      ) {
        this.handleExposure(element);
        state.exposed = true;
      }
    });
  }

  /**
   * 处理曝光事件
   */
  private handleExposure(element: Element): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.EXPOSURE,
      resourceUrl: config.resource,
      extra: config.extra
    });
  }

  /**
   * 清理所有监听
   */
  disconnect(): void {
    this.observer.disconnect();
    this.observedElements.clear();
    // exposureStates 是 WeakMap，会自动清理
  }

  /**
   * 检查元素是否正在被观察
   */
  isObserving(element: Element): boolean {
    return this.observedElements.has(element);
  }

  /**
   * 获取所有正在观察的元素（用于清理）
   */
  getObservedElements(): Element[] {
    return Array.from(this.observedElements);
  }

  /**
   * 清理特定元素的曝光状态
   */
  clearElementState(element: Element): void {
    this.exposureStates.delete(element);
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[ExposureListener] ${message}`, ...args);
    }
  }

  /**
   * 根据配置生成 IntersectionObserver 的阈值列表
   * 为什么需要这个函数：https://docs.corp.kuaishou.com/d/home/fcAAdB-0KKt_6q_wnXRPpv3A-
   */
  private buildObserverThresholds(): number[] {
    const baseThresholds = Array.from({ length: 21 }, (_, index) => Number((index / 20).toFixed(2)));
    const exposureThreshold = this.getExposureThreshold();
    if (!baseThresholds.includes(exposureThreshold)) {
      baseThresholds.push(exposureThreshold);
    }
    return baseThresholds.sort((a, b) => a - b);
  }

  /**
   * 获取当前曝光阈值（限制在 0-1 范围内）
   */
  private getExposureThreshold(): number {
    const { exposureThreshold } = this.collector.getConfig();
    if (typeof exposureThreshold !== 'number' || Number.isNaN(exposureThreshold)) {
      return 1.0;
    }
    if (exposureThreshold < 0) return 0;
    if (exposureThreshold > 1) return 1;
    return exposureThreshold;
  }
}
