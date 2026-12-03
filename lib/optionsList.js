'use strict';

// Menu source "optionsList": one button per entry of a list, a tap writes the
// entry to a target datapoint. The list comes from a datapoint holding JSON
// (array like ["Normal","Extra"] or object like {"0":"Normal"}) or, if no list
// datapoint is set, from common.states of the target datapoint itself.

function parseList(raw) {
    let data = raw;
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return [];
        }
    }
    if (Array.isArray(data)) {
        return data
            .filter(item => item !== null && item !== undefined && typeof item !== 'object')
            .map((item, i) => ({ label: String(item), key: String(i), index: i }));
    }
    if (data && typeof data === 'object') {
        return Object.entries(data)
            .filter(([, label]) => label !== null && typeof label !== 'object')
            .map(([key, label], i) => ({ label: String(label), key, index: i }));
    }
    return [];
}

// Returns [{ label, key, index }] - key is the array position or the object key
async function readOptions(adapter, menuDef) {
    try {
        if (menuDef.listDatapoint) {
            const state = await adapter.getForeignStateAsync(menuDef.listDatapoint);
            return parseList(state?.val);
        }
        if (menuDef.datapoint) {
            const obj = await adapter.getForeignObjectAsync(menuDef.datapoint);
            const states = obj?.common?.states;
            if (states && typeof states === 'object') {
                return parseList(states);
            }
        }
    } catch (e) {
        adapter.log.warn(`optionsList: reading the list failed: ${e.message}`);
    }
    return [];
}

// Text (default) or index (array position / object key) of the chosen entry
function rawValue(option, writeMode) {
    return writeMode === 'index' ? option.key : option.label;
}

// Matches the value to the type of the target datapoint
async function coerceForTarget(adapter, datapoint, value) {
    let type = 'string';
    try {
        const obj = await adapter.getForeignObjectAsync(datapoint);
        type = obj?.common?.type || 'string';
    } catch {
        // keep string
    }
    if (type === 'number') {
        const n = Number(value);
        return Number.isFinite(n) ? n : value;
    }
    if (type === 'boolean') {
        return value === true || ['true', '1', 'on'].includes(String(value).toLowerCase());
    }
    return String(value);
}

// Inline rows for a choice button. A tap sends "TG:OPTSET:<menuKey>|<row>.<col>|<position>"
// - only positions, because callback_data is limited to 64 bytes. The active entry is marked.
async function buildOptionRows(adapter, button, menuKey, coords) {
    const options = await readOptions(adapter, button);
    if (!options.length) {
        return [];
    }

    let current = null;
    try {
        const state = await adapter.getForeignStateAsync(button.datapoint);
        current = state && state.val !== null && state.val !== undefined ? String(state.val) : null;
    } catch {
        current = null;
    }

    const buttons = [];
    for (const option of options) {
        const target = await coerceForTarget(adapter, button.datapoint, rawValue(option, button.writeMode));
        const isCurrent = current !== null && String(target) === current;
        buttons.push({
            text: `${isCurrent ? '✅ ' : ''}${option.label}`,
            cmd: `TG:OPTSET:${menuKey}|${coords}|${option.index}`,
        });
    }

    const rowLength = Number(button.rowLength) > 0 ? Number(button.rowLength) : 2;
    const rows = [];
    for (let i = 0; i < buttons.length; i += rowLength) {
        rows.push(buttons.slice(i, i + rowLength));
    }
    return rows;
}

module.exports = { readOptions, rawValue, coerceForTarget, buildOptionRows };
