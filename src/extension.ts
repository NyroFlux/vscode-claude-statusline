import * as vscode from 'vscode';

let statusBarItem: vscode.StatusBarItem;
let refreshInterval: NodeJS.Timeout;

export function activate(context: vscode.SubscriptionContext) {
    // Create status bar item
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBarItem.command = 'vscode-claude-statusline.refresh';
    context.subscriptions.push(statusBarItem);
    context.subscriptions.push(vscode.commands.registerCommand('vscode-claude-statusline.refresh', async () => {
        await updateStatusBar();
    }));

    // Initial update
    updateStatusBar().catch(console.error);

    // Set up refresh interval
    const config = vscode.workspace.getConfiguration('vscode-claude-statusline');
    const intervalSeconds = config.get<number>('refreshInterval') || 300;
    refreshInterval = setInterval(() => {
        updateStatusBar().catch(console.error);
    }, intervalSeconds * 1000);

    context.subscriptions.push({
        dispose: () => {
            clearInterval(refreshInterval);
        }
    });
}

export function deactivate() {
    clearInterval(refreshInterval);
}

async function updateStatusBar() {
    try {
        const usage = await fetchUsage();
        if (usage) {
            statusBarItem.text = `$(meter) Claude: ${usage.used}/${usage.sessionLimit} (session) | ${usage.used}/${usage.weeklyLimit} (weekly)`;
            statusBarItem.tooltip = `Session limit: ${usage.sessionLimit}\nWeekly limit: ${usage.weeklyLimit}\nUsed: ${usage.used}`;
            statusBarItem.show();
        } else {
            statusBarItem.text = `$(alert) Claude Usage: Not available`;
            statusBarItem.tooltip = 'Unable to fetch usage data. Check API key and agent ID.';
            statusBarItem.show();
        }
    } catch (error) {
        console.error('Failed to fetch Claude usage:', error);
        statusBarItem.text = `$(error) Claude Usage: Error`;
        statusBarItem.tooltip = `Error: ${error instanceof Error ? error.message : String(error)}`;
        statusBarItem.show();
    }
}

async function fetchUsage(): Promise<{ weeklyLimit: number; sessionLimit: number; used: number } | null> {
    try {
        // Get API key from config or environment
        const apiKey = vscode.workspace.getConfiguration('vscode-claude-statusline').get<string>('apiKey') || process.env.PAPERCLIP_API_KEY;
        // Get agent ID from environment (we don't have a config for this yet)
        const agentId = process.env.PAPERCLIP_AGENT_ID;
        // Get API URL from environment
        const apiUrl = process.env.PAPERCLIP_API_URL;

        if (!apiKey) {
            throw new Error('Paperclip API key not found. Set it in the extension settings or PAPERCLIP_API_KEY environment variable.');
        }
        if (!agentId) {
            throw new Error('Paperclip agent ID not found. Set PAPERCLIP_AGENT_ID environment variable.');
        }
        if (!apiUrl) {
            throw new Error('Paperclip API URL not found. Set PAPERCLIP_API_URL environment variable.');
        }

        // Construct the URL for fetching usage
        // Assuming the endpoint is /api/agents/{agentId}/usage
        const url = `${apiUrl}/api/agents/${agentId}/usage`;

        const response = await fetch(url, {
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();

        // Assuming the response shape is { weeklyLimit: number, sessionLimit: number, used: number }
        // Adjust based on actual API response
        if (data.weeklyLimit !== undefined && data.sessionLimit !== undefined && data.used !== undefined) {
            return {
                weeklyLimit: data.weeklyLimit,
                sessionLimit: data.sessionLimit,
                used: data.used
            };
        } else {
            // Try to extract from nested structure if needed
            // For example, if data is { usage: { weeklyLimit, sessionLimit, used } }
            if (data.usage && data.usage.weeklyLimit !== undefined && data.usage.sessionLimit !== undefined && data.usage.used !== undefined) {
                return {
                    weeklyLimit: data.usage.weeklyLimit,
                    sessionLimit: data.usage.sessionLimit,
                    used: data.usage.used
                };
            }
            throw new Error('Unexpected response format from Paperclip API');
        }
    } catch (error) {
        console.error('Error in fetchUsage:', error);
        return null;
    }
}
