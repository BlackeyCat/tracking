/**
 * 自动绑定埋点核心实现
 */

import type { TrackingType } from '../types';
import type { AutoTrackRule, AutoTrackOptions, AutoTrackResult } from '../types/auto-track';
import { mergeAutoTrackRules } from '../configs/auto-track-rules';

/**
 * 自动绑定埋点处理器
 */
export class AutoTracker {
  private rules: AutoTrackRule[] = [];

  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(customRules: AutoTrackRule[] = []) {
    this.rules = mergeAutoTrackRules(customRules);
  }

  /**
   * 更新规则配置
   */
  updateRules(customRules: AutoTrackRule[]): void {
    this.rules = mergeAutoTrackRules(customRules);
  }

  /**
   * 扫描并绑定指定范围内的元素
   */
  scanAndBind(options: AutoTrackOptions = {}): AutoTrackResult {
    const {
      scope = 'body',
      skipExisting = true
    } = options;

    const container = this.getContainer(scope);
    if (!container) {
      throw new Error(`Container not found for scope: ${scope}`);
    }

    // 获取所有可能需要绑定的元素
    const allElements = this.getAllCandidateElements(container);

    const result: AutoTrackResult = {
      totalScanned: allElements.length,
      matched: 0,
      skipped: 0,
      bound: 0,
      typeStats: {} as Record<TrackingType, number>
    };

    // 处理每个元素
    allElements.forEach(element => {
      const bindResult = this.processElement(element, skipExisting);

      if (bindResult.matched) {
        result.matched++;
      }

      if (bindResult.skipped) {
        result.skipped++;
      }

      if (bindResult.bound) {
        result.bound++;
        if (bindResult.trackType) {
          const trackType = bindResult.trackType;
          result.typeStats[trackType] = (result.typeStats[trackType] || 0) + 1;
        } else {
          // trackType为空时的处理
        }
      }
    });

    return result;
  }

  /**
   * 为单个新增元素应用自动绑定（用于 DOM 监听）
   * 会处理元素自身以及其所有子元素
   */
  bindElement(element: Element, skipExisting: boolean = true): boolean {
    let bound = false;

    // 处理元素自身
    const selfResult = this.processElement(element, skipExisting);
    if (selfResult.bound) {
      bound = true;
    }

    // 获取所有规则的选择器
    const selectors = [...new Set(this.rules.map(rule => rule.selector))];

    // 处理子元素
    selectors.forEach(selector => {
      try {
        const children = element.querySelectorAll(selector);
        children.forEach(child => {
          const childResult = this.processElement(child, skipExisting);
          if (childResult.bound) {
            bound = true;
          }
        });
      } catch (error) {
        // 处理选择器错误
      }
    });

    if (bound) {
      // 绑定操作完成
    }

    return bound;
  }

  /**
   * 防抖处理的扫描方法
   */
  debouncedScan(options: AutoTrackOptions): Promise<AutoTrackResult> {
    const {
      scope = 'body',
      enableDebounce = true,
      debounceDelay = 100
    } = options;

    if (!enableDebounce) {
      return Promise.resolve(this.scanAndBind(options));
    }

    return new Promise((resolve) => {
      const key = `scan_${scope}`;

      // 清除之前的计时器
      if (this.debounceTimers.has(key)) {
        clearTimeout(this.debounceTimers.get(key));
      }

      // 设置新的计时器
      const timer = setTimeout(() => {
        this.debounceTimers.delete(key);
        const result = this.scanAndBind(options);
        resolve(result);
      }, debounceDelay);

      this.debounceTimers.set(key, timer);
    });
  }

  /**
   * 获取容器元素
   */
  private getContainer(scope: string): Element | null {
    if (scope === 'body') {
      return document.body;
    }

    // 如果是 class 选择器（以 . 开头）
    if (scope.startsWith('.')) {
      return document.querySelector(scope);
    }

    // 直接作为选择器处理
    return document.querySelector(scope);
  }

  /**
   * 获取所有候选元素
   */
  private getAllCandidateElements(container: Element): Element[] {
    const selectors = [...new Set(this.rules.map(rule => rule.selector))];
    const elements: Element[] = [];

    selectors.forEach(selector => {
      const found = container.querySelectorAll(selector);
      elements.push(...Array.from(found));
    });

    // 检查容器自身是否匹配
    selectors.forEach(selector => {
      if (container.matches(selector)) {
        elements.unshift(container);
      }
    });

    // 去重
    return [...new Set(elements)];
  }

  /**
   * 处理单个元素
   */
  private processElement(element: Element, skipExisting: boolean): {
    matched: boolean;
    skipped: boolean;
    bound: boolean;
    trackType?: TrackingType;
  } {
    // 检查是否已有埋点配置
    if (skipExisting && this.hasExistingTrackConfig(element)) {
      return { matched: false, skipped: true, bound: false };
    }

    // 查找匹配的规则
    const matchedRule = this.findMatchingRule(element);
    if (!matchedRule) {
      return { matched: false, skipped: false, bound: false };
    }

    // this.log('Found matching rule for element:', element, 'Rule:', matchedRule.trackType);

    // 应用规则，设置埋点属性
    const success = this.applyRule(element, matchedRule);

    if (!success) {
      // 应用规则失败
    }

    return {
      matched: true,
      skipped: false,
      bound: success,
      trackType: success ? matchedRule.trackType : undefined
    };
  }

  /**
   * 检查元素是否已有埋点配置
   */
  private hasExistingTrackConfig(element: Element): boolean {
    return element.hasAttribute('data-track-type');
  }

  /**
   * 查找元素匹配的规则
   */
  private findMatchingRule(element: Element): AutoTrackRule | null {
    for (const rule of this.rules) {
      // 检查选择器匹配
      if (!element.matches(rule.selector)) {
        continue;
      }

      // 检查额外条件
      if (rule.condition && !rule.condition(element)) {
        continue;
      }

      return rule;
    }

    return null;
  }

  /**
   * 应用规则到元素
   */
  private applyRule(element: Element, rule: AutoTrackRule): boolean {
    const targetElement = this.resolveBindingElement(element, rule);
    if (!targetElement) {
      return false;
    }
    try {
      // 设置埋点类型
      targetElement.setAttribute('data-track-type', rule.trackType);

      // 设置事件类型
      targetElement.setAttribute('data-track-events', rule.events.join(','));

      // 设置资源地址
      if (rule.getResource) {
        const resource = rule.getResource(targetElement);
        if (resource) {
          targetElement.setAttribute('data-track-resource', resource);
        }
      }

      // 设置额外数据
      if (rule.getExtra) {
        const extra = rule.getExtra(targetElement);
        if (extra && Object.keys(extra).length > 0) {
          targetElement.setAttribute('data-track-extra', JSON.stringify(extra));
        }
      }

    //   this.log('Applied auto track rule to element:', element, rule);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * 清理所有防抖计时器
   */
  cleanup(): void {
    this.debounceTimers.forEach(timer => clearTimeout(timer));
    this.debounceTimers.clear();
  }

  /**
   * 确定实际需要绑定的元素
   */
  private resolveBindingElement(element: Element, rule: AutoTrackRule): Element | null {
    if (!rule.shadowSelector) {
      return element;
    }

    const shadowRoot = (element as HTMLElement).shadowRoot;
    if (!shadowRoot) {
      return null;
    }

    return shadowRoot.querySelector(rule.shadowSelector);
  }

  /**
   * 调试日志
   */
  private log(message: string, ...args: any[]): void {
    if (localStorage.getItem('tracking-debug') === 'true') {
      console.log(`[AutoTracker] ${message}`, ...args);
    }
  }
}
