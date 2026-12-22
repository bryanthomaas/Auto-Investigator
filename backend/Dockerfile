FROM python:3.12-slim

WORKDIR /app

# Install git, OpenJDK 21, Maven, and curl for real Java compilation & test execution
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    openjdk-21-jdk-headless \
    maven \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Pre-cache official JUnit 5 Console Launcher for standalone javac+JUnit execution
RUN mkdir -p /app/.cache && \
    curl -fsSL "https://repo1.maven.org/maven2/org/junit/platform/junit-platform-console-standalone/1.11.4/junit-platform-console-standalone-1.11.4.jar" \
    -o /app/.cache/junit-platform-console-standalone-1.11.4.jar

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
