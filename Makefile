
all: setup-env setup-certs up

setup-env:
	@set -e; \
	if [ ! -f .env ]; then \
		cp .env.example .env; \
		echo "Environment file created."; \
	else \
		echo "Environment file already exists."; \
	fi

setup-certs:
	@set -e; \
	mkdir -p nginx/certs; \
	if [ -s nginx/certs/dev.crt ] && [ -s nginx/certs/dev.key ]; then \
		echo "TLS certificates already exist."; \
	elif [ -e nginx/certs/dev.crt ] || [ -e nginx/certs/dev.key ]; then \
		echo "Error: incomplete TLS certificate configuration."; \
		exit 1; \
	else \
		openssl req -x509 -nodes -days 365 \
			-newkey rsa:2048 \
			-keyout nginx/certs/dev.key \
			-out nginx/certs/dev.crt \
			-subj "/CN=localhost" \
			-addext "subjectAltName=DNS:localhost"; \
		echo "TLS certificates generated."; \
	fi

up: setup-env setup-certs
	docker compose up --build -d
stop:
	docker compose stop

down:
	docker compose down

logs:
	docker compose logs -f

status:
	docker compose ps

clean:
	docker compose down --rmi local --remove-orphans

fclean:
	docker compose down --rmi local --remove-orphans --volumes

re: clean
	$(MAKE) up

.PHONY: all setup-env setup-certs up stop down logs status clean fclean re