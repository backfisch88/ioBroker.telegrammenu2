import { t } from './i18n';
import type { EditorEdge, EditorNode, NodeData, Registry } from './registryGraph';

/** The status emoji of a node: a datapoint and rules instead of one fixed emoji */
function iconOf(data: NodeData): { datapoint: string; rules: unknown[]; fallback: string } | undefined {
    return data.emojiMode === 'dynamic'
        ? { datapoint: data.statusDatapoint || '', rules: data.statusRules || [], fallback: data.emoji || '' }
        : undefined;
}

const isMenu = (node: EditorNode): boolean => node.type === 'menu' || node.type === 'auto';
const label = (data: NodeData): string => `${data.emoji || ''} ${data.title || ''}`.trim();
const toNumber = (value: unknown): number | undefined =>
    value !== undefined && value !== '' ? Number(value) : undefined;

/** Settings that only the main menu carries and that apply to all menus */
function globalSettings(data: NodeData): Record<string, unknown> {
    const isMain = data.menuKey === 'main';
    return {
        groupingEnabled: isMain ? data.groupingEnabled !== false : undefined,
        groupableExcludeTypes:
            isMain && data.groupableExcludeTypesStr
                ? data.groupableExcludeTypesStr
                      .split(',')
                      .map((type: string) => type.trim())
                      .filter(Boolean)
                : undefined,
        navBottom: isMain ? data.navBottom !== false : undefined,
        boolTranslateEnabled: isMain ? data.boolTranslateEnabled !== false : undefined,
        boolTrueText: (isMain && data.boolTrueText) || undefined,
        boolFalseText: (isMain && data.boolFalseText) || undefined,
        dateTranslateEnabled: isMain ? data.dateTranslateEnabled !== false : undefined,
        dateFormat: (isMain && data.dateFormat) || undefined,
        dateTimeFormat: (isMain && data.dateTimeFormat) || undefined,
    };
}

/** A technical key (ASCII, lower case) from a menu title */
function slugOf(title: string): string {
    const slug = title
        .replace(/\u00e4/gi, 'ae')
        .replace(/\u00f6/gi, 'oe')
        .replace(/\u00fc/gi, 'ue')
        .replace(/\u00df/g, 'ss')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
    return slug || 'menu';
}

/**
 * Gives every menu without a key one, made from its title and unique among all menus.
 * Existing keys are never touched, so a key stays the same when the title is changed later.
 */
export function withMenuKeys(nodes: EditorNode[]): EditorNode[] {
    const taken = new Set(nodes.filter(node => isMenu(node) && node.data.menuKey).map(node => node.data.menuKey));
    let changed = false;
    const result = nodes.map(node => {
        if (!isMenu(node) || node.data.menuKey) {
            return node;
        }
        const base = slugOf(node.data.title || '');
        let key = base;
        for (let i = 2; taken.has(key) || key === 'main'; i++) {
            key = `${base}_${i}`;
        }
        taken.add(key);
        changed = true;
        return { ...node, data: { ...node.data, menuKey: key } };
    });
    return changed ? result : nodes;
}

/**
 * Gives every script button without a command one, made from its title (TG:TITLE, unique).
 * Existing commands are never touched.
 */
export function withButtonCommands(nodes: EditorNode[]): EditorNode[] {
    const isButton = (node: EditorNode): boolean => !isMenu(node) && node.type !== 'nav' && node.type !== 'choice';
    const taken = new Set(nodes.filter(node => isButton(node) && node.data.cmd).map(node => node.data.cmd));
    let changed = false;
    const result = nodes.map(node => {
        if (!isButton(node) || node.data.cmd || !node.data.scriptId) {
            return node;
        }
        const base = `TG:${slugOf(node.data.title || '').toUpperCase()}`;
        let cmd = base;
        for (let i = 2; taken.has(cmd); i++) {
            cmd = `${base}_${i}`;
        }
        taken.add(cmd);
        changed = true;
        return { ...node, data: { ...node.data, cmd } };
    });
    return changed ? result : nodes;
}

/** One button of a menu, made from the node the menu points to */
function buttonOf(node: EditorNode): Record<string, any> {
    const data = node.data;
    const isCommand = node.type === 'command';
    const hasHttp = isCommand && data.httpUrl;

    if (isMenu(node)) {
        return {
            text: label(data),
            cmd: `TG:NAV:${(data.title || '').toUpperCase()}`,
            nextMenu: data.menuKey || node.id,
            perm: data.perm || undefined,
            icon: iconOf(data),
        };
    }
    if (node.type === 'nav') {
        if (data.action === 'backmain') {
            // "Back" and "Main menu" stay together in one row
            return {
                __pair: [
                    { text: `⬅️ ${t('canvas.defaultBackTitle')}`, cmd: 'TG:NAV:BACK', navpair: true },
                    { text: `\u{1F3E0} ${t('demo.mainMenuTitle')}`, cmd: 'TG:NAV:MAIN', navpair: true },
                ],
            };
        }
        return {
            text: label(data),
            cmd: data.action === 'back' ? 'TG:NAV:BACK' : data.action === 'main' ? 'TG:NAV:MAIN' : 'TG:NAV:CANCEL',
        };
    }
    return {
        text: label(data),
        cmd: data.cmd || '',
        perm: data.perm || undefined,
        inputType:
            node.type === 'number'
                ? 'number'
                : node.type === 'text'
                  ? 'text'
                  : node.type === 'choice'
                    ? 'choice'
                    : undefined,
        listDatapoint: (node.type === 'choice' && data.listDatapoint) || undefined,
        writeMode: (node.type === 'choice' && data.writeMode === 'index' && 'index') || undefined,
        rowLength: node.type === 'choice' ? toNumber(data.rowLength) : undefined,
        nodeType: node.type,
        message: data.message || undefined,
        scriptId: data.scriptId || undefined,
        datapoint: data.datapoint || undefined,
        imageDatapoint: ((isCommand || node.type === 'toggle') && data.imageDatapoint) || undefined,
        fixedValue: (isCommand && data.datapoint && data.fixedValue) || undefined,
        prompt: (data.datapoint && data.prompt) || undefined,
        onValue: (data.datapoint && data.onValue) || undefined,
        offValue: (data.datapoint && data.offValue) || undefined,
        min: node.type === 'number' && data.min !== undefined && data.min !== '' ? data.min : undefined,
        max: node.type === 'number' && data.max !== undefined && data.max !== '' ? data.max : undefined,
        httpUrl: (isCommand && data.httpUrl) || undefined,
        httpMethod: (hasHttp && data.httpMethod) || undefined,
        httpAuthUser: (hasHttp && data.httpAuthUser) || undefined,
        httpAuthPass: (hasHttp && data.httpAuthPass) || undefined,
        httpBody: (hasHttp && data.httpBody) || undefined,
        icon: iconOf(data),
    };
}

/**
 * Turns the graph of the editor back into the registry the adapter stores.
 * The menu a node is connected from becomes its parent, the buttons of a menu are the nodes it
 * points to, top to bottom, and are wrapped into rows of the width the main menu sets.
 */
export function buildRegistry(nodes: EditorNode[], edges: EditorEdge[]): Registry {
    const mainNode = nodes.find(node => isMenu(node) && node.data.menuKey === 'main');
    const buttonsPerRow = mainNode && Number(mainNode.data.buttonsPerRow) > 0 ? Number(mainNode.data.buttonsPerRow) : 2;
    const navBottom = mainNode ? mainNode.data.navBottom !== false : true;
    const registry: Registry = {};

    for (const node of nodes.filter(isMenu)) {
        const parentEdge = edges.find(edge => {
            if (edge.target !== node.id) {
                return false;
            }
            const source = nodes.find(other => other.id === edge.source);
            return !!source && isMenu(source);
        });
        const parent = parentEdge ? nodes.find(other => other.id === parentEdge.source) : undefined;
        const data = node.data;

        const menu: Record<string, any> = {
            title: label(data),
            perm: data.perm || undefined,
            icon: iconOf(data),
            parent: parent ? parent.data.menuKey || parent.id : undefined,
            message: data.message || undefined,
            scriptId: data.scriptId || undefined,
            cmd: (data.scriptId && data.cmd) || undefined,
            imageDatapoint: data.imageDatapoint || undefined,
            ...globalSettings(data),
            trigger: data.triggerDatapoint
                ? { datapoint: data.triggerDatapoint, value: data.triggerValue || '', ackOnly: !!data.triggerAckOnly }
                : undefined,
        };
        const key = data.menuKey || node.id;

        if (node.type === 'auto') {
            const isRange = data.source === 'numberRange';
            registry[key] = {
                ...menu,
                source: data.source || 'users',
                ...(isRange
                    ? {
                          datapoint: data.datapoint || undefined,
                          min: toNumber(data.min),
                          max: toNumber(data.max),
                          step: toNumber(data.step),
                          unit: data.unit || undefined,
                          rowLength: toNumber(data.rowLength),
                          confirmMessage: data.confirmMessage || undefined,
                      }
                    : {}),
            };
            continue;
        }

        const targets = edges
            .filter(edge => edge.source === node.id)
            .map(edge => nodes.find(other => other.id === edge.target))
            .filter((target): target is EditorNode => !!target)
            .sort((a, b) => a.position.y - b.position.y);
        // Back / main menu buttons always form the last rows when this is on (default)
        const ordered = navBottom
            ? [...targets.filter(target => target.type !== 'nav'), ...targets.filter(target => target.type === 'nav')]
            : targets;

        const rows: Record<string, any>[][] = [];
        let row: Record<string, any>[] = [];
        let navStarted = false;
        for (const target of ordered) {
            const button = buttonOf(target);
            if (navBottom && target.type === 'nav' && !navStarted) {
                navStarted = true;
                if (row.length) {
                    rows.push(row);
                    row = [];
                }
            }
            if (button.__pair) {
                if (row.length) {
                    rows.push(row);
                    row = [];
                }
                rows.push(button.__pair);
                continue;
            }
            row.push(button);
            if (row.length >= buttonsPerRow) {
                rows.push(row);
                row = [];
            }
        }
        if (row.length) {
            rows.push(row);
        }
        registry[key] = { ...menu, rows };
    }
    return registry;
}

/** Layout key of every node: menus by their key, buttons by the menu they hang on and their command */
export function buildLayout(
    nodes: EditorNode[],
    edges: EditorEdge[],
    layoutKey: (menuKey: string, button: any) => string,
) {
    const layout: Record<string, { x: number; y: number }> = {};
    for (const node of nodes) {
        if (isMenu(node)) {
            layout[node.data.menuKey || node.id] = { x: node.position.x, y: node.position.y };
            continue;
        }
        const parentEdge = edges.find(edge => edge.target === node.id);
        const parent = parentEdge && nodes.find(other => other.id === parentEdge.source);
        const cmd =
            node.type === 'nav'
                ? node.data.action === 'back'
                    ? 'TG:NAV:BACK'
                    : node.data.action === 'main'
                      ? 'TG:NAV:MAIN'
                      : node.data.action === 'backmain'
                        ? 'TG:NAV:BACK+MAIN'
                        : 'TG:NAV:CANCEL'
                : node.data.cmd;
        const key = layoutKey(parent ? parent.data.menuKey || parent.id : 'orphan', { cmd, text: label(node.data) });
        layout[key] = { x: node.position.x, y: node.position.y };
    }
    return layout;
}
