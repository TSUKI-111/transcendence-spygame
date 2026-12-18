_This project has been created as part of the 42 curriculum by ykebieb, mlakhal, aijadid, mabdelha, ayboudya._

# ft_transcendence — Spy Game

## Description

Spy Game is a real-time multiplayer web-based social deduction game developed as part of the ft_transcendence project at 42.

Players join rooms and participate in games of 3 to 8 players. One player is secretly assigned the Spy role, while the other players are Detectives.

Detectives receive a secret word. The Spy must discover it without revealing their identity. Players submit clues, discuss, and vote to identify the Spy.

The project combines multiplayer gameplay, user management, real-time communication, database management and containerized infrastructure.

## Team Information

| Login | Role | Responsibilities |
|---|---|---|
| ykebieb | Developer — M1 | Game engine, gameplay rules and game lifecycle |
| mlakhal | Product Owner — M2 | Authentication, user profiles and social features |
| aijadid | Developer — M3 | Frontend, UI/UX and client integration |
| mabdelha | Project Manager — M4 | Rooms, lobby, chat and project coordination |
| ayboudya | Technical Lead — M5 | Architecture, database, DevOps and game WebSocket integration |

## Project Management

The project is divided into five interconnected modules:

- M1 — Game Engine
- M2 — Users and Authentication
- M3 — Frontend
- M4 — Rooms and Chat
- M5 — Database, DevOps and Integration

Development is organized into sprints with defined objectives, technical contracts and individual responsibilities.

GitHub is used for version control, feature branches, pull requests and code reviews. Changes affecting multiple modules are coordinated between the responsible team members.

Technical specifications and integration contracts are maintained in the `docs/` directory.

## Technical Stack

| Technology | Purpose |
|---|---|
| React | Component-based frontend |
| Vite | Frontend development and build tooling |
| TypeScript | Type safety across the application |
| NestJS | Modular backend architecture |
| PostgreSQL 17 | Relational database and data integrity |
| Prisma | ORM, database schema and migrations |
| Socket.IO | Real-time bidirectional communication |
| Nginx | Production static file serving, reverse proxy and TLS termination |
| Docker Compose | Container orchestration and consistent development environments |
| Vitest | Automated backend testing |

### Technical Choices

React provides a component-based approach to building interactive interfaces.

NestJS provides a modular backend architecture that allows team members to develop independent but interconnected features.

PostgreSQL was selected for its relational model, transactions, foreign keys and database constraints.

Prisma provides type-safe database access and version-controlled schema migrations.

Socket.IO supports real-time gameplay, room events and chat without requiring clients to continuously request updates.

Docker Compose provides an isolated and reproducible environment for all application services.

## Instructions

### Prerequisites

- Git
- Docker
- Docker Compose v2
- GNU Make
- OpenSSL
- A modern web browser

Node.js 22 is used to build the frontend and run the backend. The production frontend is served directly by Nginx without a Node.js runtime. Installing Node.js locally is not required when running the project entirely through Docker.

### Quick Start

From the project root, run:

```bash
make
```

The Makefile automatically:

- Creates `.env` from `.env.example` if missing.
- Generates a local self-signed TLS certificate and private key if missing.
- Builds and starts the Docker Compose services.
- Preserves existing configuration, certificates and persistent volumes.

Prisma migrations are applied automatically during backend startup.

Once the services are running, open:

- Application: https://localhost:8443
- Status page: https://localhost:8443/status/

The browser may display a warning because the local TLS certificate
is self-signed.

### Makefile Commands

| Command | Description |
|---|---|
| `make` or `make up` | Initialize configuration, build and start the application |
| `make stop` | Stop the containers |
| `make down` | Stop and remove containers and the Compose network |
| `make status` | Display container status |
| `make logs` | Follow container logs |
| `make clean` | Remove containers, networks, orphan containers and local images while preserving persistent volumes |
| `make fclean` | Perform a full cleanup, including removal of persistent volumes |
| `make re` | Clean, rebuild and restart the application while preserving persistent volumes |

The `make stop`, `make down`, `make clean` and `make re`
commands preserve PostgreSQL and avatar data.

**Warning:** `make fclean` permanently removes the PostgreSQL
and avatar volumes without confirmation. Use it only when
a complete data reset is intended.

Environment files, TLS certificates and host-side database
backups are preserved.

### Remote Multiplayer Setup

The application supports multiplayer across separate computers
connected to the same reachable network.

Only the host computer needs to clone the repository and run
Docker Compose. Other players only need a web browser.

#### 1. Identify the Host IP Address

On the host computer, run:

```bash
ip -br -4 addr
```

Identify the IPv4 address of the active Ethernet or Wi-Fi
interface. Do not use the loopback or Docker bridge addresses.

For the following examples, assume the host IP is `192.168.1.50`.
Replace it with the actual address of the deployment computer.

#### 2. Configure the Application Origin

Create the environment file if it does not already exist:

```bash
make setup-env
```

Update the existing `.env` file:

```env
APP_ORIGIN=https://192.168.1.50:8443
```

Keep the other environment variables unchanged.

The backend validates HTTP and WebSocket origins against
`APP_ORIGIN`. All players, including the host, must therefore
access the application using the configured URL.

#### 3. Configure HTTPS

If no valid certificate exists for the host IP address,
generate a matching certificate. Existing certificates and
private keys may be backed up securely before replacement.

Generate a certificate containing the host IP address:

```bash
mkdir -p nginx/certs

openssl req -x509 -nodes -days 365 \
  -newkey rsa:2048 \
  -keyout nginx/certs/dev.key \
  -out nginx/certs/dev.crt \
  -subj "/CN=192.168.1.50" \
  -addext "subjectAltName=DNS:localhost,IP:192.168.1.50"
```

The certificate is self-signed. Clients must establish trust
in the certificate using their browser or operating system's
certificate trust mechanism.

Never distribute or commit the private key.

#### 4. Start the Application

```bash
docker compose up --build -d --wait
docker compose restart nginx
```

This applies the updated environment configuration and TLS
certificate without removing persistent database volumes.

#### 5. Connect Remote Players

Every player must open the same application URL:

```text
https://192.168.1.50:8443
```

Only Nginx is exposed to the network. The backend and PostgreSQL
remain accessible through the internal Docker network.

The host firewall and network must allow clients to reach
port 8443.

If the host IP changes, update `APP_ORIGIN`, generate a
matching certificate and apply the configuration again.

#### Returning to Local Development

Set `APP_ORIGIN` back to:

```env
APP_ORIGIN=https://localhost:8443
```

The certificate generated above also includes localhost.

Apply the updated configuration:

```bash
docker compose up -d --wait
docker compose restart nginx
```

### Manual Setup

The following sections describe the equivalent manual setup
for users who prefer to use Docker Compose directly.

### Environment Configuration

From the project root:

```bash
cp .env.example .env
```

The environment file contains PostgreSQL configuration and the application origin.

The default local application origin is:

```text
https://localhost:8443
```

### HTTPS Configuration

Generate a local development certificate:

```bash
mkdir -p nginx/certs

openssl req -x509 -nodes -days 365 \
  -newkey rsa:2048 \
  -keyout nginx/certs/dev.key \
  -out nginx/certs/dev.crt \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost"
```

The certificate is self-signed and intended for local development. The browser may display a certificate warning.

Private keys and environment files must not be committed to Git.

### Start the Application

```bash
docker compose up --build -d
```

Check the services:

```bash
docker compose ps
```

Open the application:

```text
https://localhost:8443
```

HTTP requests on port 8080 are redirected to HTTPS.

### Development Mode

The default Docker Compose configuration serves the compiled React
production build through Nginx.

For frontend development with Vite and Hot Module Replacement (HMR),
use the optional development configuration:

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build -d --remove-orphans
```

Development mode restores the dedicated Vite frontend container and
mounts the local frontend source code into it. Frontend changes are
reflected in the browser without rebuilding the Docker image.

The application remains accessible at:

https://localhost:8443

If frontend dependencies change, rebuild the frontend image and
renew its anonymous dependency volume:

```bash
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --renew-anon-volumes frontend
```

### Switching Back to Production

```bash
docker compose -f compose.yaml up --build -d --remove-orphans
```

This removes the development frontend container and restores static
frontend delivery through Nginx.

Database and uploaded avatar volumes are preserved when switching
between deployment modes.

### Local Configuration Compatibility

Existing local `compose.override.yaml` files that reference the old
frontend service may conflict with the production configuration.

Review or update these overrides before starting the application.
Explicitly specifying `-f compose.yaml` avoids loading the local
override automatically.


### Stop the Application

```bash
docker compose down
```

Database data is preserved in a persistent Docker volume.

## Architecture

```text
                   Browser
                      |
                 HTTPS / WSS
                      |
                Nginx :8443
                 /        \
                /          \
       React static      NestJS Backend
          assets              :3000
                                |
                              Prisma
                                |
                         PostgreSQL :5432
                                |
                         Persistent Volume
```

### Frontend Production Deployment

The React frontend is compiled during a multi-stage Docker build.

The builder stage uses Node.js 22, npm, TypeScript and Vite to generate optimized production assets. The final stage copies only the generated assets into an Nginx Alpine image.

Nginx serves the compiled frontend directly, eliminating the need for a dedicated Vite development server at runtime.

Single Page Application (SPA) routing is supported through an `index.html` fallback, allowing direct navigation and browser refreshes on React Router routes.

Nginx also handles:

- HTTPS termination and HTTP-to-HTTPS redirection.
- REST API reverse proxying.
- Socket.IO and WebSocket connections.
- Uploaded avatar delivery.
- DevOps status page delivery.

Only Nginx publishes application ports to the host. NestJS and PostgreSQL communicate through the internal Docker network.

### Runtime Services

| Service | Responsibility |
|---|---|
| nginx | Production frontend, HTTPS and reverse proxy |
| backend | NestJS application and Prisma ORM |
| db | PostgreSQL 17 database |
| db-backup | Automated PostgreSQL backups |

The application is deployed using:

```bash
docker compose up --build -d
```

## Database Schema

The database is managed through a shared Prisma schema located at:

```text
backend/prisma/schema.prisma
```

### Main Models

| Model | Primary Key | Key Fields | Purpose |
|---|---|---|---|
| User | Int | username, email, passwordHash (String) | Accounts and profiles |
| Session | Int | userId (Int), tokenHash (String), expiresAt (DateTime) | Authentication sessions |
| Friendship | Int | requesterId, recipientId (Int), status (Enum) | Friend relationships |
| Room | UUID | hostId, maxPlayers (Int), status (Enum) | Multiplayer rooms |
| RoomPlayer | Composite (UUID, Int) | roomId (UUID), userId (Int), joinedAt (DateTime) | Room memberships |
| Game | UUID | roomId (UUID), phase (Enum), phaseEndsAt (DateTime) | Game state and lifecycle |
| GamePlayer | Int | gameId (UUID), userId (Int), role (Enum) | Player roles and participation |
| GameRound | Int | gameId (UUID), number (Int), outcome (Enum) | Individual game rounds |
| Clue | Int | roundId, authorGamePlayerId (Int), text (String) | Player clues |
| Vote | Int | roundId, voterGamePlayerId, targetGamePlayerId (Int) | Player votes |
| ChatMessage | Int | roomId (UUID), userId (Int), content (String) | Room and game chat |

### Main Relationships

- A user can have multiple authentication sessions.
- A user can host multiple rooms.
- A user can belong to only one room at a time.
- A room contains multiple players and can have one game.
- A game contains multiple players and rounds.
- Each round contains clues and votes.
- Chat messages belong to a room and an author.
- Friendships connect two users.

Database integrity is enforced through primary keys, foreign keys, unique indexes and SQL constraints.

### Prisma Migrations

During the backend image build, Prisma Client is generated automatically.

When the backend container starts, pending migrations are applied before NestJS starts.

After modifying the shared database schema and creating a migration, rebuild the backend image:

```bash
docker compose up --build -d backend
```

Check migration status:

```bash
docker compose exec backend npx prisma migrate status
```

Historical migrations must not be modified after they have been applied.

## Features List

### Game Engine — M1

- Spy and Detective role assignment.
- Secret word management.
- Game phases and timers.
- Clue submission.
- Discussion and voting.
- Round resolution and player elimination.
- Game completion and termination.

### Users and Authentication — M2

- User registration and login.
- Secure password hashing.
- Cookie-based session authentication.
- User profiles.
- Preset avatars.
- Friendship database model and constraints.

### Frontend — M3

- Single-page application built with React, TypeScript, Vite and Tailwind CSS.
- Client-side routing with protected pages for logged-in users.
- Landing page with game rules and terms.
- Registration and login with validation and clear error messages, including rate-limit feedback.
- Profile page to change display name and choose a preset or uploaded avatar with live preview.
- Friends page with user search, friend requests, online status and a friend profile page.
- Room creation, public room list and joining private rooms by invitation code.
- Real-time lobby with player list, host controls and chat.
- Game screens for role reveal, clue submission, discussion, voting and results, with live phase timers.
- Session restore and automatic return to an active room or game after a refresh or reconnection.
- Responsive layout for desktop and mobile screens.

### Rooms and Chat — M4

- Public and private rooms.
- Private invitation codes.
- Room capacity between 3 and 8 players.
- Room membership management.
- Host transfer.
- Game startup integration.
- Real-time room events.
- Lobby and discussion chat.

### Database and DevOps — M5

- Containerized application infrastructure.
- HTTPS reverse proxy.
- Socket.IO reverse proxy configuration.
- Persistent PostgreSQL storage.
- Shared database schema and migrations.
- Automatic Prisma Client generation.
- Automatic database migrations.
- Application health and readiness checks.
- Isolated backend test database.
- Scheduled database backups.
- Game WebSocket Gateway and authorized gameplay events.

## Dependency Security

Backend and frontend dependencies are checked using
`npm audit` and `npm audit --omit=dev`.

Security updates are validated through Docker production
builds, automated regression tests and functional checks.

### Temporary Dependency Overrides

| Dependency | Version | Reason |
|---|---|---|
| effect | 3.22.1 | GHSA-7589-6fvf-x4pw, via Prisma |
| minimatch | 11.0.10 | Security advisories affecting NestJS CLI dependencies |

These overrides are scoped to their respective parent
packages in `backend/package.json`.

They should be removed when upstream releases incorporate
the necessary security patches, followed by rebuilding
and regression testing.

## Health Checks

Application health:

```bash
curl -k https://localhost:8443/api/health
```

Expected response:

```json
{"status":"ok"}
```

Database readiness:

```bash
curl -k https://localhost:8443/api/ready
```

Expected response:

```json
{"status":"ready","database":"connected"}
```

The readiness endpoint verifies that the backend can communicate with PostgreSQL.

Docker Compose waits for PostgreSQL to become healthy before starting the backend. Nginx waits for backend readiness.

## Database Backups

PostgreSQL data persists in the `postgres_data` Docker volume.

A dedicated backup service creates PostgreSQL dumps in the `backups/` directory.

Backups are scheduled approximately every 24 hours, with automatic removal of old backup files.

Manual database backup and restoration have also been tested.

Backup files are not committed to Git.

## Selected Modules

The following modules form the current project scope.

| Module | Type | Points | Contributors |
|---|---|---:|---|
| Frontend and backend frameworks | Major | 2 | M1–M5 |
| Real-time features | Major | 2 | M1, M3, M4, M5 |
| User interaction | Major | 2 | M2, M3, M4 |
| Standard user management | Major | 2 | M2, M3, M5 |
| Web-based multiplayer game | Major | 2 | M1, M3, M4 |
| Remote players | Major | 2 | M1, M3, M4, M5 |
| Multiplayer game with more than two players | Major | 2 | M1, M3, M4 |
| ORM | Minor | 1 | M5 |
| DevOps — health monitoring and backups | Minor | 1 | M5 |
| **Total target** | | **16** | |

### Module Justification

The frontend and backend frameworks provide the foundation for a structured web application.

Real-time communication is required for synchronized rooms, chat and multiplayer gameplay.

User management and interaction allow players to authenticate, manage profiles and interact with other users.

The multiplayer modules represent the central gameplay objective of Spy Game, supporting remote participants and rooms of 3 to 8 players.

Prisma provides structured database access and migration management.

Health monitoring and database backups improve application reliability and data recovery.

The point total represents the selected target, not a claim that every module has completed final validation.

## Individual Contributions

### ykebieb — M1

- Designed and implemented the game engine.
- Defined gameplay rules and state transitions.
- Implemented game phases, timers, clues, votes and round resolution.
- Defined gameplay event contracts and integration with other modules.

### mlakhal — M2

- Implemented authentication and session management.
- Implemented password hashing and user validation.
- Worked on user profiles, avatars and social features.
- Implemented authentication tests and security checks.

### aijadid — M3

- Built the whole frontend alone: architecture, pages, components and styling.
- Implemented authentication pages and the session context shared by the app.
- Implemented the profile, friends and friend profile pages.
- Implemented the room, lobby and chat interfaces with Socket.IO events.
- Implemented the game interface and its real-time state handling for every game phase.
- Integrated every backend REST endpoint and WebSocket event agreed with M1, M2, M4 and M5.
- Handled error states, reconnection and form accessibility across the app.

### mabdelha — M4

- Implemented room creation and membership management.
- Developed room invitation, host transfer and game startup functionality.
- Implemented room events and chat.
- Coordinated room and game engine integration.

### ayboudya — M5 
- Defined the shared technical architecture and integration contracts.
- Implemented Docker Compose infrastructure and service networking.
- Configured Nginx, HTTPS, WebSocket proxying and security headers.
- Implemented production frontend deployment through Nginx.
- Automated deployment and cleanup using the Makefile.
- Managed PostgreSQL, Prisma schemas, constraints and migrations.
- Implemented health checks, readiness checks and the service status page.
- Implemented automated PostgreSQL backups and disaster recovery procedures.
- Implemented the Game WebSocket Gateway and gameplay event authorization.
- Developed game socket presence, reconnection and startup recovery handling.
- Configured and validated remote multiplayer deployment.
- Coordinated technical integration and final deployment validation.

## Current Development Status

The project is under active development.

Remaining work includes final integration, reconnection review, security verification, DevOps validation and completion of the selected module requirements.

## Resources

- [React Documentation](https://react.dev/)
- [NestJS Documentation](https://docs.nestjs.com/)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [Prisma Documentation](https://www.prisma.io/docs/)
- [Socket.IO Documentation](https://socket.io/docs/v4/)
- [Docker Documentation](https://docs.docker.com/)
- [Nginx Documentation](https://nginx.org/en/docs/)
- [Vitest Documentation](https://vitest.dev/)

### AI Usage

AI tools were used to assist with:

- Technical research and understanding concepts.
- Architecture and database design.
- Test development and troubleshooting.
- Technical documentation.

AI-assisted implementations were reviewed and tested by team members.
Each member is responsible for understanding and explaining their contributions.