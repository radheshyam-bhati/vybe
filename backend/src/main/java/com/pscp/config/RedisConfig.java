package com.pscp.config;

import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceClientConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettucePoolingClientConfiguration;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext;
import org.springframework.data.redis.serializer.StringRedisSerializer;

import java.time.Duration;

@Configuration
@EnableCaching
public class RedisConfig {

        @Value("${spring.redis.host:localhost}")
        private String redisHost;

        @Value("${spring.redis.port:6379}")
        private int redisPort;

        @Value("${spring.redis.password:}")
        private String redisPassword;

        @Value("${spring.redis.ssl.enabled:false}")
        private boolean redisSsl;

        @Value("${spring.redis.timeout:2000}")
        private int redisTimeout;

        @Value("${spring.redis.lettuce.pool.max-active:8}")
        private int maxActive;

        @Value("${spring.redis.lettuce.pool.max-idle:8}")
        private int maxIdle;

        @Value("${spring.redis.lettuce.pool.min-idle:2}")
        private int minIdle;

        @Value("${spring.redis.lettuce.pool.max-wait:3000}")
        private long maxWait;

        @Value("${vybe.redis.cache-default-ttl-minutes:30}")
        private int defaultTtlMinutes;

        @Bean
        public LettuceConnectionFactory redisConnectionFactory() {
                RedisStandaloneConfiguration redisConfig = new RedisStandaloneConfiguration();
                redisConfig.setHostName(redisHost);
                redisConfig.setPort(redisPort);
                if (redisPassword != null && !redisPassword.isBlank()) {
                        redisConfig.setPassword(redisPassword);
                }

                LettucePoolingClientConfiguration.LettucePoolingClientConfigurationBuilder clientBuilder =
                                LettucePoolingClientConfiguration.builder()
                                                .poolConfig(poolConfig())
                                                .commandTimeout(Duration.ofMillis(redisTimeout));
                if (redisSsl || (redisHost != null && redisHost.endsWith(".upstash.io"))) {
                        clientBuilder.useSsl();
                }

                return new LettuceConnectionFactory(redisConfig, clientBuilder.build());
        }

        @Bean
        public RedisTemplate<String, Object> redisTemplate(RedisConnectionFactory connectionFactory) {
                RedisTemplate<String, Object> template = new RedisTemplate<>();
                template.setConnectionFactory(connectionFactory);

                ObjectMapper objectMapper = new ObjectMapper();
                objectMapper.registerModule(new JavaTimeModule());
                objectMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
                objectMapper.activateDefaultTyping(
                                objectMapper.getPolymorphicTypeValidator(),
                                ObjectMapper.DefaultTyping.NON_FINAL,
                                JsonTypeInfo.As.PROPERTY);

                GenericJackson2JsonRedisSerializer serializer = new GenericJackson2JsonRedisSerializer(objectMapper);

                template.setKeySerializer(new StringRedisSerializer());
                template.setValueSerializer(serializer);
                template.setHashKeySerializer(new StringRedisSerializer());
                template.setHashValueSerializer(serializer);
                template.afterPropertiesSet();

                return template;
        }

        @Bean
        public CacheManager cacheManager(RedisConnectionFactory connectionFactory) {
                ObjectMapper objectMapper = new ObjectMapper();
                objectMapper.registerModule(new JavaTimeModule());
                objectMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
                objectMapper.activateDefaultTyping(
                                objectMapper.getPolymorphicTypeValidator(),
                                ObjectMapper.DefaultTyping.NON_FINAL,
                                JsonTypeInfo.As.PROPERTY);

                GenericJackson2JsonRedisSerializer serializer = new GenericJackson2JsonRedisSerializer(objectMapper);

                RedisCacheConfiguration defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
                                .entryTtl(Duration.ofMinutes(defaultTtlMinutes))
                                .serializeKeysWith(RedisSerializationContext.SerializationPair
                                                .fromSerializer(new StringRedisSerializer()))
                                .serializeValuesWith(
                                                RedisSerializationContext.SerializationPair.fromSerializer(serializer))
                                .disableCachingNullValues();

                return RedisCacheManager.builder(connectionFactory)
                                .cacheDefaults(defaultConfig)
                                .withCacheConfiguration("conversations",
                                                RedisCacheConfiguration.defaultCacheConfig()
                                                                .entryTtl(Duration.ofMinutes(10))
                                                                .serializeKeysWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(new StringRedisSerializer()))
                                                                .serializeValuesWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(serializer))
                                                                .disableCachingNullValues())
                                .withCacheConfiguration("notifications",
                                                RedisCacheConfiguration.defaultCacheConfig()
                                                                .entryTtl(Duration.ofMinutes(5))
                                                                .serializeKeysWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(new StringRedisSerializer()))
                                                                .serializeValuesWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(serializer))
                                                                .disableCachingNullValues())
                                .withCacheConfiguration("sessions",
                                                RedisCacheConfiguration.defaultCacheConfig()
                                                                .entryTtl(Duration.ofMinutes(60))
                                                                .serializeKeysWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(new StringRedisSerializer()))
                                                                .serializeValuesWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(serializer))
                                                                .disableCachingNullValues())
                                .withCacheConfiguration("users",
                                                RedisCacheConfiguration.defaultCacheConfig()
                                                                .entryTtl(Duration.ofMinutes(15))
                                                                .serializeKeysWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(new StringRedisSerializer()))
                                                                .serializeValuesWith(
                                                                                RedisSerializationContext.SerializationPair
                                                                                                .fromSerializer(serializer))
                                                                .disableCachingNullValues())
                                .build();
        }

        private org.apache.commons.pool2.impl.GenericObjectPoolConfig<?> poolConfig() {
                org.apache.commons.pool2.impl.GenericObjectPoolConfig<?> config = new org.apache.commons.pool2.impl.GenericObjectPoolConfig<>();
                config.setMaxTotal(maxActive);
                config.setMaxIdle(maxIdle);
                config.setMinIdle(minIdle);
                config.setMaxWait(Duration.ofMillis(maxWait));
                config.setTestOnBorrow(true);
                config.setTestOnReturn(false);
                return config;
        }
}
