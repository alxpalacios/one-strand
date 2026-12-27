# Numbered pictures -> mp4:  python encode.py <folder with p0000.png ...> <out.mp4> [fps] [Mbit/s, 0 = high quality]
# Uses ffmpeg from the path, or the one that comes with the Python package imageio-ffmpeg.
import shutil, subprocess, sys, glob, os
d, out, fps, rate = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else '30', float(sys.argv[4]) if len(sys.argv) > 4 else 0
exe = shutil.which('ffmpeg')
if not exe:
    import imageio_ffmpeg; exe = imageio_ffmpeg.get_ffmpeg_exe()
ext = 'png' if glob.glob(os.path.join(d, 'p[0-9]*.png')) else 'jpg'; have = sorted(glob.glob(os.path.join(d, 'p[0-9][0-9][0-9][0-9].' + ext))); nums = [int(os.path.basename(f)[1:5]) for f in have]
if nums != list(range(nums[0], nums[0] + len(nums))): sys.exit('pictures are missing: ' + str(sorted(set(range(nums[0], nums[-1] + 1)) - set(nums))[:20]))
q = ['-crf', '14'] if not rate else ['-b:v', f'{rate}M', '-maxrate', f'{rate * 1.2:.1f}M', '-bufsize', f'{rate}M']
subprocess.run([exe, '-y', '-loglevel', 'error', '-framerate', fps, '-start_number', str(nums[0]), '-i', os.path.join(d, 'p%04d.' + ext), '-c:v', 'libx264', '-preset', 'slow', *q, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], check=True)
print(out, len(nums), 'pictures', f'{os.path.getsize(out) / 1e6:.2f} MB', f'{os.path.getsize(out) * 8 / 1e6 / (len(nums) / float(fps)):.1f} Mbit/s')
