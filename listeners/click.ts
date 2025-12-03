import type { TrackingCollector } from '../core/collector';
import { EventType } from '../types';

/**
 * 点击监听器 - 监听元素点击事件
 */
export class ClickListener {
  private collector: TrackingCollector;

  private eventListeners = new WeakMap<Element, (event: Event) => void>();

  // 事件去重：记录最近处理的事件
  private lastEventDetails = new WeakMap<Element, { timestamp: number; target: Element }>();

  // 事件去重时间窗口（毫秒）
  private readonly DEBOUNCE_TIME = 100;

  constructor(collector: TrackingCollector) {
    this.collector = collector;
  }

  /**
   * 为元素添加点击监听
   */
  attachTo(element: Element): void {
    const config = this.collector.parseElementConfig(element);
    if (!config || !config.events.includes(EventType.CLICK)) {
      return;
    }

    // 检查是否已经添加过监听器，避免重复绑定
    if (this.eventListeners.has(element)) {
      return;
    }

    // 创建事件处理函数并保存引用
    const clickHandler = (e: Event) => this.handleClick(e);
    this.eventListeners.set(element, clickHandler);
    element.addEventListener('click', clickHandler);
  }

  /**
   * 移除元素的点击监听
   */
  detachFrom(element: Element): void {
    const handler = this.eventListeners.get(element);
    if (handler) {
      element.removeEventListener('click', handler);
      this.eventListeners.delete(element);
      this.cleanupEventRecord(element);
    }
  }

  /**
   * 处理点击事件
   */
  private handleClick(event: Event): void {
    const currentTarget = event.currentTarget as Element;
    const element = currentTarget;
    if (!element) return;

    // 事件去重检查
    if (this.isDuplicateEvent(element, currentTarget)) {
      return;
    }

    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    // 收集点击事件数据
    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.CLICK,
      resourceUrl: config.resource,
      extra: config.extra
    });
  }

  /**
   * 查找带有 tracking 配置的元素（向上遍历 DOM 树）
   */
  private findTrackingElement(element: Element): Element | null {
    let current: Element | null = element;

    while (current) {
      const config = this.collector.parseElementConfig(current);
      if (config) {
        return current;
      }
      current = current.parentElement;
    }

    return null;
  }

  /**
   * 检查是否为重复事件
   */
  private isDuplicateEvent(element: Element, target: Element): boolean {
    const now = Date.now();
    const lastEvent = this.lastEventDetails.get(element);

    if (lastEvent) {
      const timeDiff = now - lastEvent.timestamp;
      const isSameTarget = lastEvent.target === target;

      // 如果在时间窗口内且是相同的目标元素，视为重复事件
      if (timeDiff < this.DEBOUNCE_TIME && isSameTarget) {
        return true;
      }
    }

    // 记录当前事件
    this.lastEventDetails.set(element, {
      timestamp: now,
      target: target
    });

    return false;
  }

  /**
   * 清理所有监听器
   */
  cleanup(): void {
    // WeakMap 会自动清理，但我们可以显式清理以确保事件监听器被移除
    // 注意：这里无法遍历 WeakMap，所以需要在 manager 中跟踪元素
  }

  /**
   * 清理特定元素的事件记录
   */
  private cleanupEventRecord(element: Element): void {
    this.lastEventDetails.delete(element);
  }

  /**
   * 检查元素是否已经添加了监听器
   */
  isAttached(element: Element): boolean {
    return this.eventListeners.has(element);
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[ClickListener] ${message}`, ...args);
    }
  }
}
