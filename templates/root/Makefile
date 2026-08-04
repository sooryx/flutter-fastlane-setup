# Beta distribution helpers (scaffolded by flutter-fastlane-setup).
# Run `make` for an interactive menu, or call targets directly:
#   make beta-android ENV=staging
#   make verify-ios
#
# ENV maps to --dart-define=ENV=… (dev|staging|uat|prod). "stage" aliases staging.

ENV      ?= staging
PLATFORM ?= android
NOTES    ?=

APP_ENV := $(ENV)
ifeq ($(APP_ENV),stage)
  APP_ENV := staging
endif

export APP_ENV
export RELEASE_NOTES := $(NOTES)

.PHONY: default menu help \
	verify-android verify-ios build-android build-ios \
	beta-android beta-ios beta

default: menu

menu:
	@bash scripts/distribute_menu.sh

help:
	@echo "make                  # interactive menu"
	@echo "make beta-android ENV=staging"
	@echo "make beta-ios     ENV=uat"
	@echo "make beta         ENV=prod PLATFORM=both NOTES='otp fix'"
	@echo "make verify-ios | verify-android"
	@echo "make build-android | build-ios"
	@echo "ENV: dev | staging (alias: stage) | uat | prod  (default: staging)"

verify-android:
	cd android && bundle exec fastlane android verify

verify-ios:
	cd ios && bundle exec fastlane ios verify

build-android:
	cd android && bundle exec fastlane android build_only

build-ios:
	cd ios && bundle exec fastlane ios build_only

beta-android:
	cd android && bundle exec fastlane android beta
	bash scripts/slack_notify_release.sh --platform android --env $(APP_ENV) --lane beta --notes "$(NOTES)"

beta-ios:
	cd ios && bundle exec fastlane ios beta
	bash scripts/slack_notify_release.sh --platform ios --env $(APP_ENV) --lane beta --notes "$(NOTES)"

beta:
ifeq ($(PLATFORM),android)
	$(MAKE) beta-android
else ifeq ($(PLATFORM),ios)
	$(MAKE) beta-ios
else ifeq ($(PLATFORM),both)
	$(MAKE) beta-android
	$(MAKE) beta-ios
else
	$(error PLATFORM must be android, ios, or both)
endif
