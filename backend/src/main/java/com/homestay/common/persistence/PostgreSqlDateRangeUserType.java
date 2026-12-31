package com.homestay.common.persistence;

import java.io.Serializable;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.Objects;
import org.hibernate.usertype.UserType;

/**
 * Hibernate UserType mapping {@link LocalDateRange} to PostgreSQL {@code daterange}.
 */
public class PostgreSqlDateRangeUserType implements UserType<LocalDateRange> {

	@Override
	public int getSqlType() {
		return Types.OTHER;
	}

	@Override
	public Class<LocalDateRange> returnedClass() {
		return LocalDateRange.class;
	}

	@Override
	public boolean equals(LocalDateRange x, LocalDateRange y) {
		return Objects.equals(x, y);
	}

	@Override
	public int hashCode(LocalDateRange x) {
		return Objects.hashCode(x);
	}

	@Override
	public LocalDateRange nullSafeGet(ResultSet rs, int position, org.hibernate.type.descriptor.WrapperOptions options)
			throws SQLException {
		String raw = rs.getString(position);
		return rs.wasNull() ? null : LocalDateRange.parse(raw);
	}

	@Override
	public void nullSafeSet(PreparedStatement st, LocalDateRange value, int index,
			org.hibernate.type.descriptor.WrapperOptions options) throws SQLException {
		if (value == null) {
			st.setNull(index, Types.OTHER);
			return;
		}
		st.setObject(index, value.toPgLiteral(), Types.OTHER);
	}

	@Override
	public LocalDateRange deepCopy(LocalDateRange value) {
		return value;
	}

	@Override
	public boolean isMutable() {
		return false;
	}

	@Override
	public Serializable disassemble(LocalDateRange value) {
		return value;
	}

	@Override
	public LocalDateRange assemble(Serializable cached, Object owner) {
		return (LocalDateRange) cached;
	}
}
