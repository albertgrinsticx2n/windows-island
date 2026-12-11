import type { IslandPlugin } from './types';

type RegistryListener = () => void;

/**
 * Extensible plugin registry for Liquid Island.
 * Future features (Music, Pomodoro, Clipboard, System Monitor, Calendar, etc.)
 * only need to implement `IslandPlugin` and register here.
 */
class IslandPluginRegistry {
  private plugins = new Map<string, IslandPlugin>();
  private order: string[] = [];
  private disabledIds = new Set<string>();
  private listeners = new Set<RegistryListener>();

  register(plugin: IslandPlugin): void {
    const exists = this.plugins.has(plugin.id);
    this.plugins.set(plugin.id, plugin);
    if (!exists) {
      this.order.push(plugin.id);
    }
    this.emit();
  }

  unregister(pluginId: string): void {
    if (this.plugins.delete(pluginId)) {
      this.order = this.order.filter((id) => id !== pluginId);
      this.disabledIds.delete(pluginId);
      this.emit();
    }
  }

  setEnabled(pluginId: string, enabled: boolean): void {
    if (enabled) {
      this.disabledIds.delete(pluginId);
    } else {
      this.disabledIds.add(pluginId);
    }
    this.emit();
  }

  isEnabled(pluginId: string): boolean {
    return !this.disabledIds.has(pluginId);
  }

  getAll(): IslandPlugin[] {
    return this.order
      .map((id) => this.plugins.get(id))
      .filter((p): p is IslandPlugin => Boolean(p));
  }

  getEnabled(): IslandPlugin[] {
    return this.getAll().filter((p) => !this.disabledIds.has(p.id));
  }

  getById(id: string): IslandPlugin | undefined {
    return this.plugins.get(id);
  }

  subscribe(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const pluginRegistry = new IslandPluginRegistry();
