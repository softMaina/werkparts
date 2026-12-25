FROM maven:3-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY src ./src
RUN mvn -B verify
FROM eclipse-temurin:21-jre
COPY --from=build /src/target/payment-simulator-*.jar /service.jar
USER 10001
ENTRYPOINT ["java","-jar","/service.jar"]
