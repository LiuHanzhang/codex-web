SHELL := /bin/sh
.DEFAULT_GOAL := help

APP_NAME := codex-web
HOST ?= 127.0.0.1
PORT ?= 8214
CODEX_WEB_SHARED_IDENTITY ?= 0

VAR_DIR := $(CURDIR)/var
RUN_DIR := $(VAR_DIR)/run
LOG_DIR := $(VAR_DIR)/log
CACHE_DIR := $(VAR_DIR)/cache
PID_FILE := $(RUN_DIR)/$(APP_NAME).pid
LOG_FILE := $(LOG_DIR)/$(APP_NAME).log
SERVER_ENTRY := $(CURDIR)/src/server/main.js

.PHONY: help start stop restart status logs clean

help:
	@echo "Codex Web production service"
	@echo
	@echo "  make start    Start in the background on $(HOST):$(PORT)"
	@echo "  make stop     Stop gracefully with SIGTERM"
	@echo "  make restart  Restart the service"
	@echo "  make status   Show service status"
	@echo "  make logs     Follow the service log"
	@echo "  make clean    Stop and remove logs and runtime cache"
	@echo
	@echo "Optional: set CODEX_WEB_SHARED_IDENTITY=1 to enable shared-session message attribution."
	@echo
	@echo "Run 'npm run prepare' once before the first start."

start:
	@set -eu; \
	if [ ! -f "$(SERVER_ENTRY)" ] || [ ! -d "$(CURDIR)/scratch/asar/.vite/build" ]; then \
		echo "Error: production artifacts are missing; run 'npm run prepare' first." >&2; \
		exit 1; \
	fi; \
	mkdir -p "$(RUN_DIR)" "$(LOG_DIR)" "$(CACHE_DIR)"; \
	if [ -f "$(PID_FILE)" ]; then \
		pid=$$(sed -n '1p' "$(PID_FILE)"); \
		if [ -n "$$pid" ] && kill -0 "$$pid" 2>/dev/null; then \
			echo "Error: $(APP_NAME) is already running (PID $$pid)." >&2; \
			exit 1; \
		fi; \
		rm -f "$(PID_FILE)"; \
	fi; \
	if ! HOST="$(HOST)" PORT="$(PORT)" node -e 'const net=require("node:net"); const server=net.createServer(); server.once("error",()=>process.exit(1)); server.listen(Number(process.env.PORT),process.env.HOST,()=>server.close(()=>process.exit(0)));'; then \
		echo "Error: port $(PORT) on $(HOST) is already in use." >&2; \
		exit 1; \
	fi; \
	codex_cli=$$(command -v codex 2>/dev/null || true); \
	if [ -z "$$codex_cli" ]; then \
		echo "Error: 'codex' was not found in PATH." >&2; \
		exit 1; \
	fi; \
	echo "[$$(date '+%Y-%m-%d %H:%M:%S')] starting $(APP_NAME) on $(HOST):$(PORT)" >> "$(LOG_FILE)"; \
	NODE_ENV=production \
	CODEX_WEB_QUIET=1 \
	CODEX_WEB_SHARED_IDENTITY="$(CODEX_WEB_SHARED_IDENTITY)" \
	CODEX_CLI_PATH="$$codex_cli" \
	TMPDIR="$(CACHE_DIR)" \
	nohup node "$(SERVER_ENTRY)" --host "$(HOST)" --port "$(PORT)" >> "$(LOG_FILE)" 2>&1 < /dev/null & \
	pid=$$!; \
	echo "$$pid" > "$(PID_FILE)"; \
	sleep 2; \
	if ! kill -0 "$$pid" 2>/dev/null; then \
		echo "Error: $(APP_NAME) failed to start. Recent log output:" >&2; \
		tail -n 30 "$(LOG_FILE)" >&2 || true; \
		rm -f "$(PID_FILE)"; \
		exit 1; \
	fi; \
	echo "$(APP_NAME) started (PID $$pid, http://$(HOST):$(PORT))."; \
	echo "Log: $(LOG_FILE)"

stop:
	@set -eu; \
	if [ ! -f "$(PID_FILE)" ]; then \
		echo "$(APP_NAME) is not running (no PID file)."; \
		exit 0; \
	fi; \
	pid=$$(sed -n '1p' "$(PID_FILE)"); \
	case "$$pid" in \
		''|*[!0-9]*) echo "Error: invalid PID file: $(PID_FILE)" >&2; exit 1 ;; \
	esac; \
	if ! kill -0 "$$pid" 2>/dev/null; then \
		rm -f "$(PID_FILE)"; \
		echo "$(APP_NAME) is not running; removed stale PID file."; \
		exit 0; \
	fi; \
	echo "Stopping $(APP_NAME) (PID $$pid)..."; \
	kill -TERM "$$pid"; \
	waited=0; \
	while kill -0 "$$pid" 2>/dev/null && [ "$$waited" -lt 20 ]; do \
		sleep 1; \
		waited=$$((waited + 1)); \
	done; \
	if kill -0 "$$pid" 2>/dev/null; then \
		echo "Error: process $$pid did not exit after 20 seconds; it was not force-killed." >&2; \
		exit 1; \
	fi; \
	rm -f "$(PID_FILE)"; \
	echo "$(APP_NAME) stopped gracefully."

restart:
	@$(MAKE) --no-print-directory stop
	@$(MAKE) --no-print-directory start

status:
	@set -eu; \
	if [ ! -f "$(PID_FILE)" ]; then \
		echo "$(APP_NAME) is stopped."; \
		exit 1; \
	fi; \
	pid=$$(sed -n '1p' "$(PID_FILE)"); \
	if [ -n "$$pid" ] && kill -0 "$$pid" 2>/dev/null; then \
		echo "$(APP_NAME) is running (PID $$pid, http://$(HOST):$(PORT))."; \
		exit 0; \
	fi; \
	echo "$(APP_NAME) is stopped (stale PID file)."; \
	exit 1

logs:
	@mkdir -p "$(LOG_DIR)"
	@touch "$(LOG_FILE)"
	@tail -n 100 -f "$(LOG_FILE)"

clean:
	@$(MAKE) --no-print-directory stop
	@rm -rf "$(VAR_DIR)"
	@echo "Removed service logs and runtime cache from $(VAR_DIR)."
