import type { TrackingCollector } from '../core/collector';
import { EventType, type HoverState } from '../types';

/**
 * 悬停监听器 - 监听鼠标悬停事件和时长
 */
export class HoverListener {
  private collector: TrackingCollector;

  private hoverStates = new WeakMap<Element, HoverState>();

  private eventListeners = new WeakMap<Element, {
    mouseenter: (event: Event) => void;
    mouseleave: (event: Event) => void;
  }>();

  constructor(collector: TrackingCollector) {
    this.collector = collector;
  }

  /**
   * 为元素添加悬停监听
   */
  attachTo(element: Element): void {
    const config = this.collector.parseElementConfig(element);
    if (!config || !config.events.includes(EventType.HOVER)) {
      return;
    }

    // 检查是否已经添加过监听器，避免重复绑定
    if (this.eventListeners.has(element)) {
      return;
    }

    // 创建事件处理函数并保存引用
    const handlers = {
      mouseenter: (e: Event) => this.handleMouseEnter(e),
      mouseleave: (e: Event) => this.handleMouseLeave(e)
    };

    this.eventListeners.set(element, handlers);

    element.addEventListener('mouseenter', handlers.mouseenter);
    element.addEventListener('mouseleave', handlers.mouseleave);
  }

  /**
   * 移除元素的悬停监听
   */
  detachFrom(element: Element): void {
    const handlers = this.eventListeners.get(element);
    if (handlers) {
      element.removeEventListener('mouseenter', handlers.mouseenter);
      element.removeEventListener('mouseleave', handlers.mouseleave);
      this.eventListeners.delete(element);

      // 清理悬停状态
      this.hoverStates.delete(element);
    }
  }

  /**
   * 处理鼠标进入
   */
  private handleMouseEnter(event: Event): void {
    const targetElement = event.target as Element;

    // 查找带有 tracking 配置的元素（可能是当前元素或其祖先元素）
    const element = this.findTrackingElement(targetElement);
    if (!element) return;

    const startTime = Date.now();

    // 设置悬停状态
    const hoverState: HoverState = {
      element,
      startTime
    };

    this.hoverStates.set(element, hoverState);
  }

  /**
   * 处理鼠标离开
   */
  private handleMouseLeave(event: Event): void {
    const targetElement = event.target as Element;

    // 查找带有 tracking 配置的元素（可能是当前元素或其祖先元素）
    const element = this.findTrackingElement(targetElement);
    if (!element) return;

    const hoverState = this.hoverStates.get(element);

    if (!hoverState) return;

    const endTime = Date.now();
    const hoverDuration = endTime - hoverState.startTime;

    // 清除悬停状态
    this.hoverStates.delete(element);

    // 只有悬停时长超过阈值才上报
    if (hoverDuration >= this.getHoverThreshold()) {
      this.handleHover(element, hoverDuration);
    }
  }

  /**
   * 获取当前悬停阈值
   */
  private getHoverThreshold(): number {
    const { hoverThreshold } = this.collector.getConfig();
    return typeof hoverThreshold === 'number' ? hoverThreshold : 200;
  }

  /**
   * 处理悬停事件
   */
  private handleHover(element: Element, duration: number): void {
    const config = this.collector.parseElementConfig(element);
    if (!config) return;

    this.collector.collect({
      trackingType: config.type,
      eventType: EventType.HOVER,
      resourceUrl: config.resource,
      hoverDuration: duration,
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
   * 清理所有悬停状态和监听器
   */
  cleanup(): void {
    // WeakMap 会自动清理，但我们记录日志以便调试
  }

  /**
   * 检查元素是否已经添加了监听器
   */
  isAttached(element: Element): boolean {
    return this.eventListeners.has(element);
  }

  /**
   * 强制清理特定元素的悬停状态（用于元素被移除时）
   */
  clearElementState(element: Element): void {
    this.hoverStates.delete(element);
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[HoverListener] ${message}`, ...args);
    }
  }
}
