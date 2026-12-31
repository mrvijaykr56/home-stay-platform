package com.homestay.common.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.homestay.common.config.StorageProperties;
import com.homestay.common.exception.BadRequestException;
import java.net.URI;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

class CloudflareR2StorageAdapterTest {

	@Test
	void cloudflareR2AdapterExercisesAllMethodsWithMockedSdkClients() throws Exception {
		StorageProperties props = new StorageProperties();
		props.setR2Endpoint("https://r2.example.invalid");
		props.setR2Region("auto");
		props.setR2AccessKeyId("test-ak");
		props.setR2SecretAccessKey("test-sk");
		props.setPublicMediaBucket("pub-bucket");
		props.setPublicMediaCdnBaseUrl("https://cdn.example.com/");
		props.setPrivateKycBucket("priv-bucket");

		CloudflareR2StorageAdapter adapter = new CloudflareR2StorageAdapter(props);
		S3Client s3 = mock(S3Client.class);
		S3Presigner presigner = mock(S3Presigner.class);
		ReflectionTestUtils.setField(adapter, "s3Client", s3);
		ReflectionTestUtils.setField(adapter, "s3Presigner", presigner);

		StorageResult pub = adapter.uploadPublicMedia("properties/p1/a.jpg", new byte[]{1, 2}, "image/jpeg");
		assertThat(pub.cdnUrl()).isEqualTo("https://cdn.example.com/properties/p1/a.jpg");
		verify(s3).putObject(any(PutObjectRequest.class), any(RequestBody.class));

		adapter.deletePublicMedia("properties/p1/a.jpg");
		verify(s3).deleteObject(any(DeleteObjectRequest.class));

		assertThat(adapter.uploadPrivateKyc("kyc/b1/id.jpg", new byte[]{3, 4}, "image/jpeg"))
				.isEqualTo("kyc/b1/id.jpg");

		PresignedGetObjectRequest presigned = mock(PresignedGetObjectRequest.class);
		when(presigned.url()).thenReturn(URI.create("https://signed.example.com/id.jpg").toURL());
		when(presigner.presignGetObject(any(GetObjectPresignRequest.class))).thenReturn(presigned);
		assertThat(adapter.generatePrivateKycPresignedUrl("kyc/b1/id.jpg", Duration.ofMinutes(5)))
				.isEqualTo("https://signed.example.com/id.jpg");

		ResponseBytes<GetObjectResponse> rb = ResponseBytes.fromByteArray(
				GetObjectResponse.builder().build(), new byte[]{9, 8});
		when(s3.getObjectAsBytes(any(GetObjectRequest.class))).thenReturn(rb);
		assertThat(adapter.readPrivateObject("kyc/b1/id.jpg")).containsExactly(9, 8);

		assertThatThrownBy(() -> adapter.readLocalPublicMedia("properties/p1/a.jpg"))
				.isInstanceOf(BadRequestException.class);
	}
}
