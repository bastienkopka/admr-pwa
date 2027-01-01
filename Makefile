DOCKER_COMPOSE=docker compose

COLOR_IGREEN ?= \033[0;30;42m
COLOR_END ?= \033[0m

# Include .env file
ifneq ("$(wildcard ./.env)","")
	include ./.env
endif

default: help

.PHONY: help
help: ## Display this help.
	@awk 'BEGIN {FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n\nTargets:\n"} /^[a-zA-Z_-]+:.*?##/ { printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

################################################################################
##@ Docker
################################################################################
.PHONY: docker-build
docker-build: ##Builds current project image.
	$(DOCKER_COMPOSE) build --no-cache

.PHONY: docker-up
docker-up: ##Start containers.
	$(DOCKER_COMPOSE) up -d --remove-orphans

.PHONY: docker-stop
docker-stop: ##Stop containers.
	$(DOCKER_COMPOSE) stop
	$(DOCKER_COMPOSE) down

.PHONY: docker-prune
docker-prune: ##Remove containers, volumes and images.
	$(DOCKER_COMPOSE) down -v --rmi all

.PHONY: docker-restart
docker-restart: docker-stop docker-up ##Restart containers.

.PHONY: docker-logs
docker-logs: ##To show logs from containers.
	$(DOCKER_COMPOSE) logs -ft $(filter-out $@,$(MAKECMDGOALS))

################################################################################
##@ Containers access.
################################################################################
.PHONY: node
node: ##Open a command line in the node container.
	$(DOCKER_COMPOSE) exec node sh

.PHONY: npm
npm: ##Execute the entered command. Example: make node "npm install"
	$(DOCKER_COMPOSE) exec node sh -c "npm $(filter-out $@,$(MAKECMDGOALS))"


# https://stackoverflow.com/a/6273809/1826109
%:
	@:
