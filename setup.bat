@echo off
rem ============================================================
rem  NexAD 多语字幕台 —— 一键安装（第一次运行双击这个文件）
rem
rem  做四件事：
rem    1. 建虚拟环境 server\.venv
rem    2. 装 Python 依赖
rem    3. 装对齐用的 CPU 版 torch + stable-ts
rem    4. 下载语音识别与翻译模型
rem
rem  用法：
rem    setup.bat          下载完整模型（识别最准，约 2.9 GB）
rem    setup.bat lite     下载轻量模型（约一半体积，准确率略降）
rem ============================================================
chcp 936 >nul
setlocal enableextensions
cd /d "%~dp0"

set "PY=server\.venv\Scripts\python.exe"
set "LITE=0"
if /i "%~1"=="lite" set "LITE=1"

echo.
echo ============================================================
echo   NexAD 多语字幕台 - 安装
echo ============================================================
echo.

rem ---------- 0. 检查 Python ----------
where python >nul 2>&1
if errorlevel 1 (
  echo [!] 没有找到 python 命令。
  echo.
  echo     请先安装 Python 3.10 或更新版本：
  echo       https://www.python.org/downloads/
  echo     安装时务必勾选 "Add Python to PATH"
  echo.
  echo     装好后关掉这个窗口，重新双击 setup.bat。
  pause
  exit /b 1
)

echo [检查] 已找到 && python --version
echo.

rem ---------- 1. 虚拟环境 ----------
if exist "%PY%" (
  echo [1/4] 虚拟环境已存在，跳过
) else (
  echo [1/4] 创建虚拟环境 server\.venv ...
  python -m venv server\.venv
  if not exist "%PY%" (
    echo [!] 创建虚拟环境失败。若提示缺少 venv 模块，请重装 Python 并勾选 venv。
    pause
    exit /b 1
  )
)
echo.

rem ---------- 2. 依赖 ----------
echo [2/4] 安装依赖（首次约 800 MB，请耐心等待）...
"%PY%" -m pip install --upgrade pip --quiet
"%PY%" -m pip install -r requirements.txt
if errorlevel 1 (
  echo.
  echo [!] 依赖安装失败。常见原因：
  echo     - 网络不通：可加国内镜像
  echo       "%PY%" -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
  pause
  exit /b 1
)
echo.

rem ---------- 3. 对齐用的 torch ----------
echo [3/4] 安装 CPU 版 torch 与 stable-ts ...
rem torch 必须从 CPU 索引装，PyPI 默认会去解析几个 GB 的 CUDA 轮子
"%PY%" -m pip install --index-url https://download.pytorch.org/whl/cpu torch
if errorlevel 1 (
  echo [!] torch 安装失败。可稍后手动重试：
  echo     "%PY%" -m pip install --index-url https://download.pytorch.org/whl/cpu torch
  echo     （失败也不致命：没有 torch 时"参考原文对齐"会自动退回纯识别）
)
rem stable-ts 只用对齐功能，--no-deps 避免拖入 openai-whisper
"%PY%" -m pip install --no-deps stable-ts
echo.

rem ---------- 4. 模型 ----------
echo [4/4] 下载模型（走 hf-mirror.com，国内可直连）...
if "%LITE%"=="1" (
  echo     使用轻量模型：faster-whisper-medium + NLLB-600M
  "%PY%" server\fetch_models.py asr
  "%PY%" server\fetch_models.py mt
) else (
  echo     使用完整模型：faster-whisper-large-v3-turbo + NLLB-1.3B
  "%PY%" server\fetch_models.py asrbest
  "%PY%" server\fetch_models.py mtbig
)
if errorlevel 1 (
  echo.
  echo [!] 模型下载失败。可稍后单独重试：
  echo     "%PY%" server\fetch_models.py asrbest
  echo     "%PY%" server\fetch_models.py mtbig
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   安装完成！
echo ============================================================
echo.
echo   启动服务： server\_run_server.cmd
echo   然后打开： http://127.0.0.1:8124/
echo.
echo   （没有窗口一直开着是对的：服务在后台运行，日志在 server\_server.log）
echo.
pause