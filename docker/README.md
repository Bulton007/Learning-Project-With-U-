# Local containers

From the repository root run `docker compose -f docker/compose.yaml up --build`.
The store runs at http://localhost:8080/dashboard and admin at http://localhost:8081/dashboard.
Run `docker compose -f docker/compose.yaml down` to stop the stack.

Each service builds one npm workspace and serves static assets on port 8080 inside the container.
Only the loopback interface is published. The admin demo has no authentication.
