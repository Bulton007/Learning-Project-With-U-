FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY src/main ./src/main
RUN mvn -B -ntp -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/bytebay-api.jar app.jar
USER 10001
ENTRYPOINT ["java", "-Xmx256m", "-jar", "app.jar"]
