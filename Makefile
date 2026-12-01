.DEFAULT_GOAL := help
.PHONY: help install check c test t local-test clean build rebuild run dev pack all depcruise vendor-tree-corpus case-folding vendor-error-registry error-registry

# Colors
BLUE := \033[0;34m
GREEN := \033[0;32m
YELLOW := \033[0;33m
RED := \033[0;31m
NC := \033[0m

PACKAGE_NAME := mthds

# Helper function to print titles
define PRINT_TITLE
	@echo "$(BLUE)━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━$(NC)"
	@echo "$(BLUE)$(1)$(NC)"
	@echo "$(BLUE)━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━$(NC)"
	@echo ""
endef

define HELP
Manage $(PACKAGE_NAME) located in $(CURDIR).
Usage:

make install    - Install dependencies
make all        - Clean, check, and test
make check      - Run quality checks, excluding tests
make test       - Run the test suite
make local-test - Run only the tests CI skips (the ../mthds registry check, case-insensitive lister cases)
make dev        - Watch mode: auto rebuild on changes

make build      - Build the project
make rebuild    - Clean and rebuild
make clean      - Remove build artifacts
make run        - Build and run the CLI banner
make depcruise  - Check architectural boundaries

make vendor-tree-corpus - Copy the method-tree corpus from ../conformance (or CONFORMANCE=<checkout>)
make case-folding       - Regenerate the case folding table from scripts/unicode/
make vendor-error-registry REF=<commit> [MTHDS=<checkout>] - Vendor the core error registry at a commit of ../mthds (or MTHDS=<checkout>)
make vendor-error-registry RELEASE=<version>                - Vendor the core error registry of an mthds release
make error-registry     - Regenerate src/problems/registry.generated.ts from the vendored registry

make pack       - Create tarball for local npx testing

make c          - Shorthand -> check
make t          - Shorthand -> test

endef
export HELP

help:
	@echo "$$HELP"

install:
	$(call PRINT_TITLE,"Installing Dependencies")
	@npm install
	@echo "$(GREEN)✓ Installation complete$(NC)"

build:
	$(call PRINT_TITLE,"Building Project")
	@npm run build
	@echo "$(GREEN)✓ Build complete$(NC)"

test:
	$(call PRINT_TITLE,"Running Tests")
	@npx vitest run
	@echo "$(GREEN)✓ All tests passed$(NC)"

# The tests CI never runs, since it runs on Linux with no sibling checkout: the check of the
# vendored error registry against the mthds checkout beside this repository, and the lister's
# cases that need a case-insensitive file system. Each is skipped with its reason in its title
# on a host that lacks what it needs. Keep LOCAL_TEST_FILES and LOCAL_TEST_NAMES to that set.
# The verbose report also lists as skipped every test the name filter leaves out; LOCAL_TEST_SHOWN
# drops those lines and keeps a skip that gives its reason.
LOCAL_TEST_FILES := tests/unit/problems/registry.test.ts tests/unit/method-tree/lister.test.ts
LOCAL_TEST_NAMES := in the checkout beside this repository|a lone file named in another case
LOCAL_TEST_SHOWN := !/↓ / || /\(skipped: /

local-test:
	$(call PRINT_TITLE,"Running the tests CI skips")
	@bash -o pipefail -c 'npx vitest run --reporter=verbose $(LOCAL_TEST_FILES) -t "$(LOCAL_TEST_NAMES)" | awk '\''$(LOCAL_TEST_SHOWN)'\'''
	@echo "$(GREEN)✓ Local-only tests passed$(NC)"

depcruise:
	$(call PRINT_TITLE,"Checking Architectural Boundaries")
	@npm run depcruise
	@echo "$(GREEN)✓ protocol/ boundary intact$(NC)"

vendor-tree-corpus:
	$(call PRINT_TITLE,"Vendoring the method-tree corpus")
	@node scripts/vendor-method-tree-corpus.mjs $(CONFORMANCE)

case-folding:
	$(call PRINT_TITLE,"Generating the case folding table")
	@node scripts/gen-case-folding.mjs

vendor-error-registry:
	$(call PRINT_TITLE,"Vendoring the core error registry")
	@if [ -n "$(RELEASE)" ]; then \
		node scripts/vendor-error-registry.mjs --release $(RELEASE); \
	elif [ -n "$(REF)" ]; then \
		node scripts/vendor-error-registry.mjs $(REF) $(MTHDS); \
	else \
		echo "$(RED)Give REF=<commit> (with MTHDS=<checkout> when it is not ../mthds) or RELEASE=<version>$(NC)"; \
		exit 1; \
	fi

error-registry:
	$(call PRINT_TITLE,"Generating the error registry module")
	@node scripts/gen-error-registry.mjs

check:
	@npm run check
	@echo "$(GREEN)✓ All checks passed$(NC)"

clean:
	$(call PRINT_TITLE,"Cleaning Build Artifacts")
	@rm -rf dist/
	@rm -rf *.tsbuildinfo
	@echo "$(GREEN)✓ Clean complete$(NC)"

rebuild: clean build

all: clean check test
	@echo "$(GREEN)✓ All complete$(NC)"

run: rebuild
	@node dist/cli.js

dev:
	$(call PRINT_TITLE,"Watching for Changes")
	@npx tsc --watch

pack: rebuild
	$(call PRINT_TITLE,"Creating Tarball")
	@npm pack
	@echo ""
	@echo "$(GREEN)✓ Tarball created$(NC)"
	@echo "$(YELLOW)Test with: npx ./$(PACKAGE_NAME)-$$(node -p \"require('./package.json').version\").tgz$(NC)"

# Shorthands
c: check
t: test
