// The browser's graphics flags, chosen by platform: Direct3D on Windows, Metal on a Mac, whatever there is elsewhere.
export const flags = [...(process.platform === 'win32' ? ['--use-gl=angle', '--use-angle=d3d11'] : process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-webgl', '--ignore-gpu-blocklist'];
